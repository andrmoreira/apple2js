let audioCtx=null;
let motorBuffer=null;
let stepBuffer=null;
let motorSource=null;
let motorGain=null;
let masterGain=null;
let motorWanted=false;
let motorRetryTimer=null;
let lastStepTime=0;

async function loadBuffer(url) {
    try {
        const response = await fetch(url);
        const data = await response.arrayBuffer();
        return audioCtx.decodeAudioData(data);
    } catch (e) {
        return null;
    }
}

function trimStepBuffer() {
    if (!stepBuffer) {
        return;
    }
    const data = stepBuffer.getChannelData(0);
    const sampleRate = stepBuffer.sampleRate;

    let start = 0;
    for (let i = 0; i < data.length; i++) {
        if (Math.abs(data[i]) > 0.02) {
            start = i;
            break;
        }
    }

    start = Math.max(0, start - Math.floor(sampleRate * 0.01));

    const length = Math.min(data.length - start, Math.floor(sampleRate * 0.25));
    const trimmed = audioCtx.createBuffer(1, length, sampleRate);
    const dst = trimmed.getChannelData(0);
    for (let i=0; i<length; i++) {
        dst[i] = data[start + i];
    }
    stepBuffer = trimmed;
}

function ensureContext() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();

        masterGain = audioCtx.createGain();
        masterGain.gain.value = 1.0;

        const compressor = audioCtx.createDynamicsCompressor();
        compressor.threshold.value = -12;
        compressor.ratio.value = 6;

        masterGain.connect(compressor);
        compressor.connect(audioCtx.destination);

        loadBuffer(new URL('./sounds/disk-motor.mp3', import.meta.url)).then(buffer => {
            motorBuffer = buffer;
        });
        loadBuffer(new URL('./sounds/disk-step.mp3', import.meta.url)).then(buffer => {
            stepBuffer = buffer;
            trimStepBuffer();
        });
    }
    return audioCtx;
}

export function preloadDiskAudio() {
    ensureContext();
}

export function unlockDiskAudio() {
    const ctx = ensureContext();
    if (ctx.state !== 'running') {
        ctx.resume();
    }
}

export function startMotor() {
    const ctx = ensureContext();
    motorWanted = true;

    if (motorSource || ctx.state !== 'running') {
        return;
    }

    if (!motorBuffer) {
        if (!motorRetryTimer) {
            motorRetryTimer = setTimeout(() => {
                motorRetryTimer = null;
                if (motorWanted) {
                    startMotor();
                }
            }, 100);
        }
        return;
    }

    motorSource = ctx.createBufferSource();
    motorSource.buffer = motorBuffer;
    motorSource.loop = true;

    motorGain = ctx.createGain();
    motorGain.gain.value = 0.5;

    motorSource.connect(motorGain);
    motorGain.connect(masterGain);
    motorSource.start();
}

export function stopMotor() {
    motorWanted = false;

    if (motorRetryTimer) {
        clearTimeout(motorRetryTimer);
        motorRetryTimer = null;
    }

    if (!motorSource) {
        return;
    }

    try {
        motorSource.stop();
    } catch (e) {}
    motorSource = null;
    motorGain = null;
}

export function playStep() {
    const ctx = ensureContext();
    if (!stepBuffer || ctx.state !== 'running') {
        return;
    }

    const now = performance.now();
    const gap = now - lastStepTime;

    if (gap < 40) {
        return;
    }
    lastStepTime = now;

    const source = ctx.createBufferSource();
    source.buffer = stepBuffer;
    source.playbackRate.value = 1.0;

    const gain = ctx.createGain();
    gain.gain.value = 0.9;

    source.connect(gain);
    gain.connect(masterGain);
    source.start();
}
