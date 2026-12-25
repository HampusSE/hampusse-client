import { findGameMemory } from './ownership-bridge.mjs';
import { createMemoryOwnership } from './memory-ownership.mjs';
import { createPixiAdapter } from './pixi-adapter.mjs';
import { createMapCalibration } from './map-calibration.mjs';
import { installStateInspector, openScene } from './scene.mjs';
import { nativeAction } from '../team-setup.mjs';

// Only packaged functions go into this declaration. Parameters travel as typed CDP arguments.
const install = `function(memory, socket) {
 if(location.origin!=='https://play.gota.io') return null;
 return (${openScene})(this,memory,socket,${createPixiAdapter},${createMemoryOwnership},${createMapCalibration},${installStateInspector},${nativeAction});
}`;
const origin = 'https://play.gota.io/';
const group = 'gota-state';

export function playable(tab) {
  return tab && !tab.incognito && tab.url?.startsWith(origin) && !tab.pendingUrl;
}

export class Session {
  constructor(tabId) {
    this.target = { tabId };
    this.moveEpoch = 0;
    this.moveId = 0;
    this.missedMoves = 0;
    this.closed = false;
    this.attached = false;
    this.command = async (method, params = {}) => {
      if (this.closed || !this.attached) throw Error('Disconnected');
      return chrome.debugger.sendCommand(this.target, method, params);
    };
  }
  async attach() {
    if (!playable(await chrome.tabs.get(this.target.tabId)) || this.closed)
      throw Error('Open Gota.io');
    await chrome.debugger.attach(this.target, '1.3');
    this.attached = true;
    if (this.closed || !playable(await chrome.tabs.get(this.target.tabId))) {
      await this.close();
      throw Error('Page changed');
    }
  }
  async discover() {
    const cmd = this.command;
    try {
      // Match the existing Pixi stage. Never import game scripts or send heap contents to Windows.
      const proto = await cmd('Runtime.evaluate', {
        objectGroup: group,
        expression:
          "location.origin==='https://play.gota.io' && document.querySelector('#canvas') && document.querySelector('#pServer span') ? Array.prototype : null",
      });
      if (!proto.result.objectId) return false;
      const memory = await findGameMemory(cmd);
      if (!memory) throw Error('Waiting for game connection');
      const arrays = await cmd('Runtime.queryObjects', {
        prototypeObjectId: proto.result.objectId,
        objectGroup: group,
      });
      const camera = await cmd('Runtime.callFunctionOn', {
        objectId: arrays.objects.objectId,
        objectGroup: group,
        functionDeclaration: function () {
          for (const children of this) {
            if (!Array.isArray(children) || children.length !== 6) continue;
            const layer = children.find((item) => item?.uid === 9 && item.parent?.uid === 1);
            const camera = layer?.parent;
            if (
              camera?.parent?.uid === 2 &&
              !camera.parent.parent &&
              camera.children === children &&
              !camera.destroyed &&
              layer.worldTransform &&
              Array.isArray(layer.children)
            )
              return camera;
          }
          return null;
        }.toString(),
      });
      if (!camera.result.objectId) return false;
      const controller = await cmd('Runtime.callFunctionOn', {
        objectId: camera.result.objectId,
        functionDeclaration: install,
        arguments: [
          memory.memory ? { objectId: memory.memory } : { value: null },
          { objectId: memory.socket },
        ],
        objectGroup: 'hse-controller',
      });
      if (controller.exceptionDetails || !controller.result.objectId)
        throw Error('Unsupported scene');
      this.handle = controller.result.objectId;
      return true;
    } finally {
      await cmd('Runtime.releaseObjectGroup', { objectGroup: group }).catch(() => {});
    }
  }
  async invoke(method, ...values) {
    if (!this.handle) return null;
    const reply = await this.command('Runtime.callFunctionOn', {
      objectId: this.handle,
      returnByValue: true,
      functionDeclaration:
        'function(method,...args){if(location.origin==="https://play.gota.io")return this[method](...args)}',
      arguments: [method, ...values].map((value) => ({ value })),
    });
    if (reply.exceptionDetails) throw Error('Game changed');
    return reply.result.value;
  }
  read(display = null) {
    return this.invoke('read', display);
  }
  async party(action, data) {
    if (this.handle) return this.invoke('party', action, data);
    if (!['info', 'connect', 'spawn', 'scout'].includes(action)) return false;
    const page = await this.command('Runtime.evaluate', {
      expression: "location.origin==='https://play.gota.io' ? window : null",
      objectGroup: 'party',
    });
    if (!page.result.objectId) return null;
    try {
      const reply = await this.command('Runtime.callFunctionOn', {
        objectId: page.result.objectId,
        functionDeclaration: nativeAction.toString(),
        arguments: [{ value: action }, { value: data }],
        returnByValue: true,
      });
      return reply.result.value;
    } finally {
      await this.command('Runtime.releaseObjectGroup', { objectGroup: 'party' }).catch(() => {});
    }
  }
  async move(x, y, verify = false) {
    const epoch = this.moveEpoch,
      id = ++this.moveId;
    const allowed = await chrome.tabs.sendMessage(
      this.target.tabId,
      { type: 'aim', x, y, id },
      { frameId: 0 },
    );
    if (!allowed || epoch !== this.moveEpoch || this.closed) return false;
    if (allowed.previous) this.lastMoveAt = allowed.previous;
    this.missedMoves = allowed.previous === 0 ? this.missedMoves + 1 : 0;
    await this.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    if (verify || this.missedMoves >= 3) {
      const received = await chrome.tabs.sendMessage(
        this.target.tabId,
        { type: 'checkAim', id },
        { frameId: 0 },
      );
      if (!received) return false;
      this.lastMoveAt = Date.now();
      this.missedMoves = 0;
    }
    return epoch === this.moveEpoch && !this.closed;
  }
  async respawn(letter) {
    if (!/^[A-Z]$/.test(letter)) return;
    const code = letter.charCodeAt(0);
    const key = {
      code: 'Key' + letter,
      key: letter.toLowerCase(),
      windowsVirtualKeyCode: code,
      nativeVirtualKeyCode: code,
    };
    await this.command('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
    await this.command('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  }
  eject(down) {
    return this.command('Input.dispatchKeyEvent', {
      type: down ? 'rawKeyDown' : 'keyUp',
      code: 'KeyW',
      key: 'w',
      windowsVirtualKeyCode: 87,
      nativeVirtualKeyCode: 87,
    });
  }
  space(down, binding = 'SPACE') {
    if (!/^(SPACE|[A-Z0-9])$/.test(binding)) throw Error('Unsupported split key');
    const space = binding === 'SPACE';
    const vk = space ? 32 : binding.charCodeAt(0);
    return this.command('Input.dispatchKeyEvent', {
      type: down ? 'rawKeyDown' : 'keyUp',
      code: space ? 'Space' : (/^[0-9]$/.test(binding) ? 'Digit' : 'Key') + binding,
      key: space ? ' ' : binding.toLowerCase(),
      windowsVirtualKeyCode: vk,
      nativeVirtualKeyCode: vk,
    });
  }
  async reset() {
    await this.invoke('stop').catch(() => {});
    this.handle = null;
    await this.command('Runtime.releaseObjectGroup', { objectGroup: 'hse-controller' }).catch(
      () => {},
    );
  }
  async close() {
    const pending = this.invoke('stop').catch(() => {});
    this.closed = true;
    await pending;
    if (this.attached) await chrome.debugger.detach(this.target).catch(() => {});
    this.attached = false;
  }
}
