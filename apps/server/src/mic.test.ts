// @ts-nocheck -- throwaway: macOS input level around voice input
import * as CP from "node:child_process"; import * as Crypto from "node:crypto"; import * as FS from "node:fs"; import * as P from "node:path"; import { it } from "vite-plus/test"; import { out } from "./e2eSrv.ts"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts";
const H = import.meta.dirname, L = K.LABEL, bash = (c, ms = 300_000) => { const r = CP.spawnSync("bash", ["-c", c], { encoding: "utf8", timeout: ms }); return `${r.stdout}${r.stderr}`.trim(); };
const SWIFT = `import CoreAudio
import Foundation
func addr(_ s: AudioObjectPropertySelector, _ c: AudioObjectPropertyScope, _ e: UInt32) -> AudioObjectPropertyAddress { AudioObjectPropertyAddress(mSelector: s, mScope: c, mElement: e) }
var dev = AudioDeviceID(0); var n = UInt32(4); var a = addr(kAudioHardwarePropertyDefaultInputDevice, kAudioObjectPropertyScopeGlobal, 0)
AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &n, &dev)
var got: Float32 = -1
for e in [UInt32(0), 1, 2] { var p = addr(kAudioDevicePropertyVolumeScalar, kAudioDevicePropertyScopeInput, e); if !AudioObjectHasProperty(dev, &p) { continue }
  if CommandLine.arguments[1] == "set" { var v = Float32(CommandLine.arguments[2])!; let r = AudioObjectSetPropertyData(dev, &p, 0, nil, 4, &v); if r != 0 { FileHandle.standardError.write("set \\(e) \\(r)\\n".data(using: .utf8)!) } }
  else if got < 0 { var s = UInt32(4); AudioObjectGetPropertyData(dev, &p, 0, nil, &s, &got) } }
if CommandLine.arguments[1] == "get" { print(Int((got * 100).rounded())) }
`;
it("microphone level", async () => { D.os(); const d = K.tmp("snd"), VOL = P.join(d, "vol");
  const model = (async () => { const f = P.join(d, "parakeet-unified-en-0.6b-Q8_0.gguf"), c = CP.spawn("curl", ["-sSfL", "--retry", "3", "-o", f, "https://huggingface.co/handy-computer/parakeet-unified-en-0.6b-gguf/resolve/7e948f21b7bdbac698d3318db9d350f1096f3b6c/parakeet-unified-en-0.6b-Q8_0.gguf"], { stdio: "inherit" }); await new Promise((x) => c.on("exit", x)); const h = Crypto.createHash("sha256"); for await (const x of FS.createReadStream(f)) h.update(x); out(`speech model sha ok ${h.digest("hex") === "4b50b6dd862bf6e346929aaf4f5eaacec003bfa3f56462d6c874b41ef2f38795"}`); })();
  out(`audio ${bash(`export HOMEBREW_NO_AUTO_UPDATE=1; B=$(command -v brew || echo /opt/homebrew/bin/brew); $B install --quiet switchaudio-osx 2>&1 | tail -1; $B install --cask --quiet blackhole-2ch 2>&1 | tail -2; sudo -n killall coreaudiod; sleep 3; S=$(command -v SwitchAudioSource || echo /opt/homebrew/bin/SwitchAudioSource); $S -t output -s 'BlackHole 2ch'; $S -t input -s 'BlackHole 2ch'; echo "in $($S -c -t input) out $($S -c -t output)"; osascript -e 'set volume output volume 100'`).replace(/\s+/g, " ").slice(-500)}`);
  FS.writeFileSync(`${VOL}.swift`, SWIFT); out(`level tool ${bash(`swiftc -O '${VOL}.swift' -o '${VOL}' 2>&1 | tail -3; '${VOL}' get; '${VOL}' set 0.5; '${VOL}' get; '${VOL}' set 1; '${VOL}' get; osascript -e 'input volume of (get volume settings)'`).replace(/\s+/g, " ")}`); await model; D.build(L);
  for (const [label, args] of L === "base" ? [["", ""]] : [["", ""], ["-as-main", "--enable-features=WebRtcAllowInputVolumeAdjustment"]]) { const r = CP.spawnSync(process.execPath, [P.join(H, "e2eMic.ts")], { stdio: "inherit", timeout: 400_000, env: D.cleanEnv({ E2E_LABEL: `${L}${label}`, E2E_ARGS: args, VOL, CLIP: P.join(H, "e2eLoud.wav"), MODELS: d }) }); out(`${L}${label} exit ${r.status} ${r.signal ?? ""}`); }
}, 1_800_000);
