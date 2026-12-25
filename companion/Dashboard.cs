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
    readonly Button pin;
    public Action<int> SelectView;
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
        ClientSize = new Size(484, 140);
        StartPosition = FormStartPosition.Manual;
        var area = Screen.PrimaryScreen.WorkingArea;
        Location = new Point(Math.Max(area.Left, area.Right - Width - 20), area.Top + 48);
#if TEST
        ShowInTaskbar = false;
        Opacity = 0;
#endif
        AddLabel("Gota.io   /   Live stats", 16, 11, 280, lime);
        pin = AddButton("Pinned", 377, 9, 93, 30);
        pin.ForeColor = lime;
        pin.Click += (sender, e) => {
            TopMost = !TopMost;
            pin.Text = TopMost ? "Pinned" : "Pin on top";
            pin.ForeColor = TopMost ? lime : muted;
        };
        message = AddLabel("Open Gota.io in Chrome to start.", 16, 90, 456, muted);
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
            row.Click += (sender, e) => SelectView((int)row.Tag);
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
            row.Visible = i < views.Length;
            if (!row.Visible) continue;
            var view = views[i];
            row.Tag = view.key;
            row.Text = string.Format("P{0,-6}{1,-12}{2,-12}{3,-9}{4,-8}{5}", i+1, Value(view.mass),
                Value(view.peak), Value(view.pieces), Value(view.fps), Value(view.ping));
        }
        message.Top = 83 + views.Length * 44;
        message.Text = views.Length == 0 ? "Open Gota.io in Chrome to start." : "Click a row to switch tabs. Ping is in ms.";
        ClientSize = new Size(484, message.Bottom + 13);
    }
}
