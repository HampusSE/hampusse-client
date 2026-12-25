using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed class GameView
{
    public int key { get; set; }
    public long? mass { get; set; }
    public long? pieces { get; set; }
    public long? fps { get; set; }
    public long? ping { get; set; }
    public bool linked { get; set; }
    public bool auto { get; set; }
    public int tracked { get; set; }
    public bool scout { get; set; }
    public long? peak { get; set; }
}

internal sealed class Snapshot
{
    public string type { get; set; }
    public GameView[] views { get; set; }
}

internal static class Host
{
    const int MaxBytes = 8192;
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = MaxBytes, RecursionLimit = 6 };
    static readonly Stream Input = Console.OpenStandardInput();
    static readonly Stream Output = Console.OpenStandardOutput();
    static readonly Encoding Utf8 = new UTF8Encoding(false, true);
    static Dictionary<int, long?> peaks = new Dictionary<int, long?>();

    static byte[] ReadExactly(int length)
    {
        if (length <= 0 || length > MaxBytes) throw new InvalidDataException();
        var bytes = new byte[length];
        for (int offset = 0; offset < length;)
        {
            int read = Input.Read(bytes, offset, length - offset);
            if (read == 0) throw new EndOfStreamException();
            offset += read;
        }
        return bytes;
    }

    static string ReadMessage()
    {
        int length = BitConverter.ToInt32(ReadExactly(4), 0);
        return Utf8.GetString(ReadExactly(length));
    }

    static void Send(object message)
    {
        var data = Utf8.GetBytes(Json.Serialize(message));
        Output.Write(BitConverter.GetBytes(data.Length), 0, 4);
        Output.Write(data, 0, data.Length);
        Output.Flush();
    }

    static GameView[] Update(string text)
    {
        var snapshot = Json.Deserialize<Snapshot>(text);
        if (snapshot == null || snapshot.type != "snapshot" || snapshot.views == null || snapshot.views.Length > 4)
            throw new InvalidDataException();

        var next = new Dictionary<int, long?>();
        foreach (var view in snapshot.views)
        {
            if (view == null || view.key < 1 || next.ContainsKey(view.key) || view.tracked < 0 || view.tracked > 20000 || (view.auto && (!view.linked || view.scout))) throw new InvalidDataException();
            foreach (long? n in new[] { view.mass, view.pieces, view.fps, view.ping })
                if (n < 0 || n > 1000000000000L) throw new InvalidDataException();

            long? best;
            peaks.TryGetValue(view.key, out best);
            if (view.mass.HasValue && (!best.HasValue || view.mass > best)) best = view.mass;
            view.peak = next[view.key] = best;
        }
        peaks = next;
        return snapshot.views;
    }

    static async Task Listen(Dashboard window)
    {
        try
        {
            Send(new { type = "ready", version = 1 });
            while (!window.IsDisposed)
            {
                string text = await Task.Run((Func<string>)ReadMessage);
                var views = Update(text);
                window.RenderViews(views);
                Send(new { type = "views", views });
            }
        }
        catch (EndOfStreamException) { }
        catch (Exception) { Environment.ExitCode = 1; }
        finally { window.Close(); }
    }

    [STAThread]
    static void Main(string[] args)
    {
        if (args.Length == 0 || args[0] != "chrome-extension://fodpedlmjenmciddkgobadngdigopanl/")
        {
            Environment.ExitCode = 2;
            return;
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var window = new Dashboard())
        {
            window.Control = (action, key) => {
                if (action != "pause" && !peaks.ContainsKey(key)) return;
                try { Send(new { type = action, key }); }
                catch (IOException) { window.Close(); }
            };
            window.Shown += async (sender, e) => await Listen(window);
            Application.Run(window);
        }
    }
}
