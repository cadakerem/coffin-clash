using Microsoft.Xna.Framework;
using Microsoft.Xna.Framework.Graphics;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;

namespace CoffinGame
{
    sealed class PhoneControls : IDisposable
    {
        readonly string address;
        Process host;
        ConcurrentQueue<(long Time, string Line)> messages;
        Texture2D qr;
        bool panel, failed;
        long lastSeen;
        string phase;
        int target, turn;
        string first = "-", second = "-";
        readonly HashSet<(string Seat, string Action)> presses = new();

        public bool Confirm => presses.Contains(("1", "confirm")) || presses.Contains(("2", "confirm"));
        public bool Fire1 => presses.Contains(("1", "fire"));
        public bool Fire2 => presses.Contains(("2", "fire"));
        public bool Upgrade1 => presses.Contains(("1", "upgrade"));
        public bool Upgrade2 => presses.Contains(("2", "upgrade"));

        public PhoneControls()
        {
#if PHONE_CONTROLS
            var args = Environment.GetCommandLineArgs();
            if (args.Length == 3 && args[1] == "--phones") address = args[2];
#else
            address = null;
#endif
        }

        void Start()
        {
            failed = false;
            var start = new ProcessStartInfo("node")
            {
                WorkingDirectory = Path.Combine(AppContext.BaseDirectory, "Phones"),
                UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardInput = true, RedirectStandardOutput = true,
                ArgumentList = { "host.mjs", address }
            };
            host = Process.Start(start);
            lastSeen = Environment.TickCount64;
            // A new queue per process keeps late callbacks out of the next session.
            var queue = messages = new ConcurrentQueue<(long, string)>();
            host.OutputDataReceived += (_, e) =>
            {
                if (e.Data != null && queue.Count < 128)
                    queue.Enqueue((Environment.TickCount64, e.Data));
            };
            host.BeginOutputReadLine();
        }

        public void Update(GraphicsDevice device, string state, int side, bool toggle, bool connect)
        {
            // One update per tap. No held state, repeats or synthetic keyboard input.
            presses.Clear();
            if (toggle) panel = !panel;
            try
            {
                if (panel && connect && address != null)
                {
                    if (host != null) { Dispose(); return; }
                    Start();
                }
                if (host == null) return;
                if (host.HasExited) throw new IOException();
                if (phase != state || target != side)
                {
                    phase = state;
                    target = side;
                    host.StandardInput.WriteLine($"{++turn} {state} {side}");
                }

                long now = Environment.TickCount64;
                while (messages.TryDequeue(out var message))
                {
                    lastSeen = message.Time;
                    string[] fields = message.Line.Split(' ');
                    switch (fields[0])
                    {
                        case "clear":
                            qr?.Dispose();
                            qr = null;
                            break;
                        case "qr":
                            using (var stream = new MemoryStream(Convert.FromBase64String(fields[1])))
                                qr = Texture2D.FromStream(device, stream);
                            break;
                        case "seats":
                            if (first != fields[1]) presses.RemoveWhere(p => p.Seat == "1");
                            if (second != fields[2]) presses.RemoveWhere(p => p.Seat == "2");
                            if ((first == "-" && fields[1] != "-") || (second == "-" && fields[2] != "-"))
                                panel = false;
                            first = fields[1];
                            second = fields[2];
                            break;
                        case "press":
                            if (now - message.Time > 250 || fields[1] != turn.ToString()) break;
                            if ((fields[2] == "1" && IsOnline(first)) || (fields[2] == "2" && IsOnline(second)))
                                presses.Add((fields[2], fields[3]));
                            break;
                    }
                }
                if (now - lastSeen > 6000) throw new IOException();
            }
            catch (Exception error) when (error is IOException or InvalidOperationException or System.ComponentModel.Win32Exception)
            {
                Dispose();
                failed = panel = true;
            }
        }

        static bool IsOnline(string phone) => phone == "A" || phone == "B";

        static string Label(string phone)
        {
            if (phone == "-") return "Keyboard";
            return "Phone " + phone.ToUpperInvariant() + (IsOnline(phone) ? "" : " (away)");
        }

        public void Draw(SpriteBatch batch, Texture2D pixel, SpriteFont font, bool menu)
        {
            void Box(int x, int y, int w, int h, Color color) =>
                batch.Draw(pixel, new Rectangle(x, y, w, h), color);
            void Text(string value, int x, int y, Color color, float scale = 1.3f) =>
                batch.DrawString(font, value, new Vector2(x, y), color, 0, Vector2.Zero, scale, SpriteEffects.None, 0);

            var ink = new Color(23, 19, 35);
            var gold = new Color(255, 213, 126);
            if (address != null || menu || panel)
            {
                Box(492, 32, 936, 52, ink * 0.94f);
                Text("P1   " + Label(first), 518, 45, Color.Cyan);
                Text("P2   " + Label(second), 816, 45, Color.Tomato);
                Text(panel ? "[F2]  Hide phone panel" : "[F2]  Phone controls", 1148, 45, gold);
            }
            if (!panel) return;

            bool full = first != "-" && second != "-";
            int height = address == null ? 260 : host == null ? (failed ? 430 : 300) : full ? 308 : qr == null ? 220 : 620;
            Box(1300, 102, 560, height, ink);
            Box(1300, 102, 560, 4, gold);
            Text("PHONE CONTROLS", 1330, 133, gold, 1.65f);
            if (address == null)
            {
                Text("Optional local play for either tower", 1330, 200, Color.White);
                Text("See README for the phone build", 1330, 248, Color.White);
                Text("and --phones launch instructions.", 1330, 283, Color.White);
            }
            else if (host == null)
            {
                Text("Controller+ runs on this computer.", 1330, 200, Color.White);
                Text("Use trusted Wi-Fi only. No public relay.", 1330, 243, Color.White);
                Text("Local HTTP is unencrypted.", 1330, 286, Color.White);
                if (failed)
                {
                    Text("Phone host unavailable or expired.", 1330, 341, Color.Tomato);
                    Text("Check Node, SDK, address and port.", 1330, 382, Color.White);
                }
                Text(failed ? "[F3]  Retry" : "[F3]  Start local host", 1330, height + 30, gold);
            }
            else
            {
                if (full)
                {
                    Text("Both towers have phones.", 1330, 205, Color.White);
                    Text("Away? Reopen the same tab within 5 min.", 1330, 295, Color.White);
                    Text("Use Leave on a phone to free its tower.", 1330, 253, Color.White);
                }
                else if (qr == null) Text("Connecting to local host...", 1330, 205, Color.White);
                else
                {
                    Text("Same Wi-Fi? Scan and open in a browser.", 1330, 182, Color.White);
                    Box(1408, 230, 344, 344, Color.White);
                    batch.Draw(qr, new Vector2(1420, 242), Color.White);
                    Text("Choose P1 or P2 on the phone.", 1330, 593, Color.White);
                }
                Text("[F3]  Disconnect all and stop", 1330, height + 30, gold);
            }
        }

        public void Dispose()
        {
            qr?.Dispose();
            qr = null;
            first = second = "-";
            phase = null;
            presses.Clear();
            if (host == null) return;
            try
            {
                if (!host.HasExited)
                {
                    try { host.StandardInput.Close(); }
                    catch (IOException) { } // The pipe closed first.
                    if (!host.WaitForExit(300)) host.Kill();
                }
            }
            catch (InvalidOperationException) { } // Already exited.
            finally { host.Dispose(); host = null; }
        }
    }
}
