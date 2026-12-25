using System;
using System.Drawing;
using System.Globalization;
using System.Windows.Forms;

internal sealed class Dashboard : Form
{
    readonly Color lime = Color.FromArgb(226, 238, 120);
    readonly Color muted = Color.FromArgb(175, 184, 164);
    readonly Button[] rows = new Button[4];
    readonly Label message;
    readonly Button[] toggles = new Button[4];
    readonly Label[] roles = new Label[4];
    readonly Label[] counts = new Label[4];
    readonly Button pin;
    public Action<string, int> Control;
    protected override bool ShowWithoutActivation { get { return true; } }

    public Dashboard()
    {
        Text = "HampusSE Client";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        TopMost = true;
        BackColor = Color.FromArgb(17, 19, 16);
        ForeColor = Color.FromArgb(240, 243, 232);
        Font = new Font("Segoe UI", 10);
        ClientSize = new Size(648, 140);
        StartPosition = FormStartPosition.Manual;
        var area = Screen.PrimaryScreen.WorkingArea;
        Location = new Point(Math.Max(area.Left, area.Right - Width - 20), area.Top + 48);
#if TEST
        ShowInTaskbar = false;
        Opacity = 0;
#endif
        AddLabel("Gota.io   /   Live stats", 16, 11, 280, lime);
        pin = AddButton("Pinned", 541, 9, 93, 30);
        pin.ForeColor = lime;
        pin.Click += (sender, e) => {
            TopMost = !TopMost;
            pin.Text = TopMost ? "Pinned" : "Pin on top";
            pin.ForeColor = TopMost ? lime : muted;
        };
        var stop = AddButton("Stop all   F8", 422, 9, 110, 30);
        stop.ForeColor = Color.FromArgb(255, 171, 146);
        stop.Click += (sender, e) => Control("pause", 0);
        KeyPreview = true;
        KeyDown += (sender, e) => {
            if (e.KeyCode != Keys.F8) return;
            e.SuppressKeyPress = true;
            Control("pause", 0);
        };
        AddLabel("CELLS", 481, 49, 64, muted);
        AddLabel("AUTO", 560, 49, 74, muted);
        message = AddLabel("Open Gota.io in Brave or Chrome to start.", 16, 90, 618, muted);
        AddLabel("VIEW", 24, 49, 60, muted);
        AddLabel("MASS", 81, 49, 82, muted);
        AddLabel("PEAK", 176, 49, 80, muted);
        AddLabel("PIECES", 269, 49, 66, muted);
        AddLabel("FPS", 341, 49, 56, muted);
        AddLabel("PING", 402, 49, 68, muted);
        for (int i = 0; i < rows.Length; i++)
        {
            Button row = AddButton("", 14, 78 + i * 44, 456, 39);
            row.Visible = false;
            row.Font = new Font("Consolas", 10);
            row.TextAlign = ContentAlignment.MiddleLeft;
            row.Padding = new Padding(6,0,0,0);
            row.Click += (sender, e) => Control("focus", (int)row.Tag);
            var toggle = AddButton("", 541, 78 + i * 44, 93, 39);
            toggle.Click += (sender, e) => Control("toggle", (int)toggle.Tag);
            toggles[i] = toggle;
            counts[i] = AddLabel("", 481, 84 + i * 44, 54, muted);
            roles[i] = AddLabel("", 541, 84 + i * 44, 93, muted);
            roles[i].TextAlign = ContentAlignment.MiddleCenter;
            roles[i].Visible = counts[i].Visible = toggle.Visible = false;
            rows[i] = row;
        }
    }

    Label AddLabel(string text, int x, int y, int width, Color color)
    {
        var label = new Label { Text = text, ForeColor = color, TextAlign = ContentAlignment.MiddleLeft };
        label.SetBounds(x, y, width, 26);
        Controls.Add(label);
        return label;
    }

    Button AddButton(string title, int x, int y, int width, int height)
    {
        var button = new Button { Text = title, Cursor = Cursors.Hand, FlatStyle = FlatStyle.Flat };
        button.BackColor = Color.FromArgb(33, 38, 29);
        button.FlatAppearance.BorderSize = 0;
        button.FlatAppearance.MouseOverBackColor = Color.FromArgb(54, 64, 43);
        button.SetBounds(x, y, width, height);
        Controls.Add(button);
        return button;
    }

    static string Value(long? number)
    {
        if (!number.HasValue) return "—";
        if (number >= 1000000000) return (number.Value / 1000000000d).ToString("0.#") + "B";
        if (number >= 1000000) return (number.Value / 1000000d).ToString("0.##") + "M";
        return number.Value.ToString("N0", CultureInfo.InvariantCulture);
    }

    public void RenderViews(GameView[] views)
    {
        for (int i = 0; i < rows.Length; i++)
        {
            var row = rows[i];
            if (i >= views.Length) toggles[i].Visible = roles[i].Visible = false;
            row.Visible = counts[i].Visible = i < views.Length;
            if (!row.Visible) continue;
            var view = views[i];
            row.Tag = toggles[i].Tag = view.key;
            var toggle = toggles[i];
            toggle.Visible = toggle.Enabled = view.linked && !view.scout;
            roles[i].Visible = !toggle.Enabled;
            roles[i].Text = view.scout ? "Scout" : "Unlinked";
            toggle.Text = view.auto ? "On" : "Off";
            toggle.ForeColor = view.auto ? Color.FromArgb(17, 19, 16) : muted;
            toggle.BackColor = view.auto ? lime : Color.FromArgb(33, 38, 29);
            toggle.FlatAppearance.MouseOverBackColor = view.auto ? Color.FromArgb(243, 250, 168) : Color.FromArgb(54, 64, 43);
            counts[i].Text = view.linked ? view.tracked.ToString() : "—";
            row.Text = string.Format("P{0,-6}{1,-12}{2,-12}{3,-9}{4,-8}{5}", i+1, Value(view.mass),
                Value(view.peak), Value(view.pieces), Value(view.fps), Value(view.ping));
        }
        message.Top = 83 + views.Length * 44;
        message.Text = views.Length == 0 ? "Open Gota.io in Brave or Chrome to start." : "Click a row to switch. Choose Link game in your browser to enable Auto.";
        ClientSize = new Size(648, message.Bottom + 13);
    }
}
