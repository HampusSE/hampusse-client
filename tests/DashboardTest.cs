using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;

internal static class DashboardTest
{
    [STAThread]
    static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var ui = new Dashboard())
        {
            var events = new List<string>();
            ui.Control = (action, key) => events.Add(action + key);
            ui.Show();
            ui.RenderViews(new[] {
                new GameView { key=12, linked=true, tracked=32, mass=24100, peak=34500, pieces=4, fps=240, ping=34 },
                new GameView { key=29, linked=true, tracked=17, auto=true, mass=13880, peak=15000, pieces=2, fps=165, ping=41 },
                new GameView { key=41, linked=true, scout=true, tracked=11 },
                new GameView { key=55 }
            });
            var buttons = ui.Controls.OfType<Button>();
            foreach (string text in new[] {"P1", "Off", "On", "Stop all"})
                buttons.Single(b => b.Visible && b.Text.StartsWith(text)).PerformClick();
            if (buttons.Any(b => b.Visible && b.Left > 500 && b.Top >= 160))
                throw new Exception("Unavailable player can toggle Auto");
            if (string.Join(",", events) != "focus12,toggle12,toggle29,pause0")
                throw new Exception("Dashboard control routing failed");
            using (var preview = new Bitmap(ui.Width, ui.Height))
            {
                ui.DrawToBitmap(preview, new Rectangle(0,0,ui.Width,ui.Height));
                preview.Save("test-results/dashboard.png");
            }
            ui.RenderViews(new GameView[0]);
            if (buttons.Any(b => b.Tag != null && b.Visible))
                throw new Exception("Stale buttons after disconnect");
            Console.WriteLine("Dashboard passed. Player toggles, focus, stop all, scouts and disconnect.");
        }
    }
}