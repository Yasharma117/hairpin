// A small sound bed, synthesised: an 800 cc three-cylinder through four gears, tyre roar on wet tar, wind and drizzle.
// Silent until the first tap (browsers require it). M mutes.
export function makeAudio() {
  let ac = null, on = true, master, eng, eng2, engF, roadG, windG, gear = 1, rpm = .3;
  const RATIOS = [0, 3.6, 2.1, 1.4, 1.0];
  function noise(seconds = 2) {
    const b = ac.createBuffer(1, ac.sampleRate * seconds, ac.sampleRate), d = b.getChannelData(0);
    let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + .02 * w) / 1.02; d[i] = last * 3.5; }   // brown
    const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.start(); return s;
  }
  function unlock() {
    if (ac) { ac.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
    master.gain.linearRampToValueAtTime(on ? .9 : 0, ac.currentTime + 1.5);
    engF = ac.createBiquadFilter(); engF.type = 'lowpass'; engF.frequency.value = 500; engF.Q.value = 2;
    const eg = ac.createGain(); eg.gain.value = .05; engF.connect(eg).connect(master);
    eng = ac.createOscillator(); eng.type = 'sawtooth'; eng2 = ac.createOscillator(); eng2.type = 'sawtooth'; eng2.detune.value = 14;
    eng.connect(engF); eng2.connect(engF); eng.start(); eng2.start();
    const rf = ac.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 900; rf.Q.value = .5;
    roadG = ac.createGain(); roadG.gain.value = 0; noise().connect(rf).connect(roadG).connect(master);
    const wf = ac.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 400;
    windG = ac.createGain(); windG.gain.value = .05; noise(3).connect(wf).connect(windG).connect(master);
  }
  function update(speed, hold, dt) {
    if (!ac) return;
    // simple gearbox: shift up at high revs, down at low
    rpm = speed * RATIOS[gear] * 1.25 + .12;
    if (rpm > .95 && gear < 4) gear++; else if (rpm < .4 && gear > 1) gear--;
    const f = 28 + rpm * 95 * (hold ? 1.06 : 1), now = ac.currentTime;
    eng.frequency.setTargetAtTime(f, now, .08); eng2.frequency.setTargetAtTime(f * 1.5, now, .08);
    engF.frequency.setTargetAtTime(300 + rpm * 900 + (hold ? 400 : 0), now, .1);
    roadG.gain.setTargetAtTime(.02 + speed * .09, now, .2);
    windG.gain.setTargetAtTime(.03 + speed * .05, now, .3);
  }
  function toggle() { on = !on; if (ac) master.gain.setTargetAtTime(on ? .9 : 0, ac.currentTime, .2); }
  return { unlock, update, toggle };
}
