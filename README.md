# Coffin Clash

> A 2-player local combat game where you push a coffin toward your rival — then defend your tower from what crawls out of it.

![Gameplay](coffin-clash.gif)

## 🎮 About The Game
Coffin Clash is a local 2-player game built around a tug-of-war coffin and a wave-defense twist. Two towers face off with a coffin caught between them. Firing arrows at the coffin knocks it toward your opponent's side — land enough hits and it slams into their tower.

The game runs in a repeating three-phase loop:

- **⚔️ Combat:** Fire arrows to push the coffin toward your rival's tower. Every hit also earns gold.
- **🛒 Shop:** Spend gold between rounds to upgrade your tower's push power and level.
- **💀 Invasion:** Waves of skeletons (and eventually a boss) spawn from the coffin and march on both towers — defend yourself before the next round begins.

Whoever's tower runs out of health first loses.

## 🕹️ Controls
- **Player 1:** `D` to fire, `W` to upgrade in the Shop.
- **Player 2:** `Left Arrow` to fire, `Up Arrow` to upgrade in the Shop.
- **Space:** Start game / confirm in Shop / return to menu after Game Over.
- **Esc:** Quit.

### Optional phone controls (DesktopGL)

Two people can play on one computer without sharing keys. Either tower can use a phone, or both can. The keyboard always works. The normal build needs no Node.js or SDK. Its F2 panel points here.

For the phone build, use the .NET 8 SDK, Git, Node.js 22+ and npm. Run these commands in the project folder. Install the SDK once per output folder. Check that Git prints `35e3a4132e9a8eced61333e1b179463ba9e55c09` before running npm.

```sh
dotnet build -c Release -p:PhoneControls=true
git clone --depth 1 --branch v0.40.5 https://github.com/controller-plus/sdk.git bin/Release/net8.0/Phones/sdk
git -C bin/Release/net8.0/Phones/sdk rev-parse HEAD
npm ci --prefix bin/Release/net8.0/Phones/sdk --omit=dev --ignore-scripts --no-audit --no-fund
```

Keep the [SDK Integration License and notices](https://github.com/controller-plus/sdk/blob/35e3a4132e9a8eced61333e1b179463ba9e55c09/LICENSE.md) in the SDK directory. To run the local host tests, use `node --test bin/Release/net8.0/Phones/host.test.mjs`.

1. Replace the example below with the computer's private Wi-Fi IPv4 address. Use a trusted network only. Local HTTP and WebSockets are unencrypted. Anyone with the QR on that network can take a free phone slot.
   ```sh
   dotnet bin/Release/net8.0/coffin-clash.dll --phones 192.168.1.20
   ```
2. Press **F2**, then **F3** to start the Controller+ host on this computer (TCP 49511). On the same Wi-Fi, scan the QR on the game screen with the phone camera and open it in a browser. No app or account needed. Choose **P1** (left, cyan) or **P2** (right, tomato). Press F2 again to show or hide the panel at any time. Play continues while it is open.
3. Either player can start. Tap **Fire** once per arrow. In the Shop, **Upgrade** spends 500 gold if available. **Summon** ends shopping for both. Only the tower under attack fires during Invasion. **To menu** returns both players after Game Over.
4. Keep the same tab to reconnect within five minutes of a drop. **Leave** frees that tower and changes the QR. In the open panel, F3 stops all phone connections or retries a failed start. Check the address, port and SDK installation if it fails. Omit `--phones` to play offline.

The game starts Node only on request. The local SDK host serves this game's page and SDK client modules. The browser keeps the invitation and reconnect ticket in tab storage. Only the phase, tower availability and actions cross the game process boundary along with pairing and connection status. The game keeps scores, damage and purchases. No public relay, analytics or internet service is needed to play. Sessions last up to six hours.

## 🛠️ Tech Stack
- **C#**
- **MonoGame Framework**

## 🏁 Getting Started
1. Clone this repository: `git clone https://github.com/cadakerem/coffin-clash.git`
2. Open the `.sln` solution file in **Visual Studio**.
3. Restore NuGet packages, build, and run the project! (All necessary MonoGame Content assets are included).

## 🤝 Developer & Contributions
Developed by Kerem Barbaros Karnabat ([@cadakerem](https://github.com/cadakerem)).



Contributions, issues, and feature requests are welcome! Feel free to check the [Issues page](https://github.com/cadakerem/Coffin-Clash/issues).

## 📜 License
This project is licensed under the [MIT License](LICENSE). Commercial sale, distribution, or repackaging for profit is strictly prohibited.
