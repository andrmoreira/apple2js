import {Bus} from './src/bus.js';
import {Video} from './src/video.js';
import {Speaker} from './src/audio.js';
import {CPU6502} from './submodules/cpu6502/cpu.js';
import {Memory} from './src/memory.js';
import {rom as romApple2} from './src/roms/apple2/rom.js';
import {rom as romApple2a} from './src/roms/apple2a/rom.js';
import {rom as romApple2Plus} from './src/roms/apple2plus/rom.js';
import {mountKeyboard} from './src/keyboard.js';
import {DiskII} from './src/disk2.js';
import {
    createSave,
    loadSave,
    saveToSlot,
    loadFromSlot} from './src/savestate.js';
import {
    unlockDiskAudio,
    startMotor,
    stopMotor,
    playStep} from './src/disk-sound.js';
import {openSaveModal,setEmulatorForModal} from './src/savemodal.js';

let currentModel = 'apple2';
try {
    const savedModel = localStorage.getItem('apple2-model');
    if (savedModel === 'apple2' ||
            savedModel === 'apple2a' ||
            savedModel === 'apple2plus') {
        currentModel = savedModel;
    }
} catch(e) {}
let rom = currentModel === 'apple2a' ?
    romApple2a :
    currentModel === 'apple2plus' ?
    romApple2Plus : romApple2;

mountKeyboard('#keyboard');

const canvas = document.getElementById('screen');
const mem = new Memory();
const bus = new Bus(mem);
const video = new Video(canvas, bus, {mode: 'color'});
const speaker = new Speaker();
const cpu = new CPU6502(mem);
const disk2 = new DiskII(mem, bus, {
    driveLight: (driveNumber, on) => {
        const drive = document.getElementById(`drive${driveNumber}`);

        if (drive) {
            drive.classList.toggle('active', on);
            drive.classList.toggle('on', on);
        }
    },
    motorOn: () => {
        if (!muted) {
            startMotor();
        }
    },
    motorOff: () => stopMotor(),
    step: () => {
        if (!bootPlaying && !muted) {
            playStep();
        }
    },
});

window.disk2=disk2;

// Download
window.downloadDisk = (driveNumber = 1) => {
    const bytes = disk2.exportDsk(driveNumber);
    if (!bytes) {
        alert('No disk in drive ' + driveNumber);
        return;
    }

    const blob = new Blob([bytes], {type: 'application/octet-stream'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `drive${driveNumber}.dsk`;
    a.click();
    URL.revokeObjectURL(a.href);
};

// Save State
const emu = {
    cpu,
    mem,
    bus,
    video,
    disk2
};
window.saveState = (slot) => {
    saveToSlot(emu, slot);
}
window.loadState = (slot) => {
    loadFromSlot(emu, slot);
}
setEmulatorForModal(emu);
window.openSaveModal=openSaveModal;

// Config
function openConfigModal()
{
    document.getElementById('config-modal').hidden = false;
}
function closeConfigModal()
{
    document.getElementById('config-modal').hidden = true;
}
window.openConfigModal = openConfigModal;
window.closeConfigModal = closeConfigModal;

document.getElementById('config-close')?.addEventListener('click', closeConfigModal);

let sv = null;
let currentDecoder = "CANVAS_YUV";
let padCanvas = null;
let padCtx = null;
let displayConfig = null;
let shaderIntervalMs = 1000 / 30;
let lastShaderTime = 0;
let lastCpuTime = 0;
let cpuAccumulator = 0;
let lastVideoState = "";
let shaderFrames = 0;
let shaderTimeTotal = 0;

// 1.022727 MHz / 60fps = 17045 cycles per frame
const CPU_HZ = 1022727;

window.resetEmu = () => {
    video.showCursor=true;
    if (typeof cpu.cpuReset === 'function')
        cpu.cpuReset();
    else
        cpu.cpuInit();
    bus.key = 0;
};

let powered = false;
let bootTrillPlayed = false;
let bootAudio = new Audio(new URL('./src/sounds/disk-boot.mp3', import.meta.url));
bootAudio.volume = 0.8;
bootAudio.preload = 'auto';

let bootPlaying = false;

let muted = false;
try {
    muted = localStorage.getItem('apple2-muted') === '1';
} catch(e) {}

bootAudio.volume = muted ? 0 : 0.8;
bootAudio.muted = muted;
speaker.setMuted(muted);

function syncMuteButton()
{
    const btn = document.getElementById('mute-btn');
    if (btn) {
        btn.textContent = muted ? 'UNMUTE' : 'MUTE';
    }
}
window.toggleMute = () => {
    muted = !muted;
    try {
        localStorage.setItem('apple2-muted', muted ? '1' : '0');
    } catch(e) {}
    bootAudio.volume = muted ? 0 : 0.8;
    bootAudio.muted = muted;
    speaker.setMuted(muted);
    if (!muted) speaker.start();
    syncMuteButton();
    return muted;
};
window.isMuted = () => muted;

window.askPowerCycle = () => {
    return !powered ||
        confirm("Power cycle the Apple II?");
};

window.setPower = async (on) => {
    if (on) {
        if (!muted) {
            try {
                await speaker.start();
            } catch(e) {
                console.warn('Audio start blocked', e);
            }
            const p = unlockDiskAudio();
            if (p && typeof p.then === 'function') {
                try {
                    await p;
                } catch(e) {
                    console.warn('Disk audio unlock failed', e);
                }
            }
        }
        const autoBoot = currentModel !== 'apple2';
        if (!bootTrillPlayed && autoBoot && !muted) {
            bootPlaying = true;
            bootAudio.currentTime = 0;
            try {
                await bootAudio.play();
                bootTrillPlayed = true;
            } catch(e) {
                console.warn('Boot audio blocked', e);
                bootPlaying = false;
            }
            bootAudio.onended = () => {
                bootPlaying = false;
            };
            setTimeout(() => {
                bootPlaying = false;
            }, 900);
        }
    }
    video.showCursor=(currentModel === 'apple2');
    const wasPowered = powered;
    powered = on;
    if (!on) {
        bootTrillPlayed = false;
        bootAudio.pause();
        bootAudio.currentTime = 0;
        stopMotor();
        disk2.reset();
        mem.ram.fill(0, 0, 0xC000);
        bus.key = 0;
        cpuAccumulator = 0;
        lastVideoState = "";
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        if (sv) {
            try {
                if (!padCanvas) {
                    padCanvas = document.createElement('canvas');
                    padCanvas.width = 592;
                    padCanvas.height = 416;
                    padCtx = padCanvas.getContext('2d', {
                        willReadFrequently: true,
                        alpha: false
                    });
                }
                padCtx.fillStyle = "#000";
                padCtx.fillRect(0,0,592,416);
                sv.image = new screenEmu.ImageInfo(padCtx.getImageData(0,0,592,416));
                sv.vsync();
            } catch(e) {
                console.warn('Power-off cleanup failed', e);
            }
        }
    } else {
        if (!wasPowered) {
            mem.powerOn();
        }
        if (rom) {
            const buf = rom instanceof Uint8Array ? rom : new Uint8Array(rom);
            bootImage(buf);
            video.render();
        } else {
            window.resetEmu();
        }
    }
};

window.restart = async () => {
    await window.setPower(false);
    await window.setPower(true);
};

// Audio ($C030)
bus.hookIO(0xC030, 0xC030, () => {
    speaker.toggle();
});

// Video ($C050-$C057)
bus.hookIO(0xC050, 0xC057, (addr) => {
    video.write(addr);
});

function pressEmuKey(code)
{
    if (!muted) speaker.start();
    let c = typeof code === 'string' ? code.charCodeAt(0) : code;
    if (c === 8 || c === 127) c = 8;
    if (c === 13 || c === 10) c = 13;
    if (c >= 97 && c <= 122) c -= 32;
    if (c < 32 && c !== 7 && c !== 8 && c !== 9 && c !== 10 && c !== 11 && c !== 13 && c !== 21 && c !== 27) return;
    bus.key = (c & 0x7F) | 0x80;
}

window.pressEmuKey = pressEmuKey;

window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.key.length === 1) {
        pressEmuKey(e.key);
    } else if (e.key === 'Enter') {
        pressEmuKey(13);
    } else if (e.key === 'Backspace') {
        pressEmuKey(8);
    }
});

canvas.addEventListener('click', () => {
    if (!muted) speaker.start();
});
canvas.addEventListener('touchend', () => {
    if (!muted) speaker.start();
});

function connectDiskDrive(driveNumber)
{
    const drive = document.getElementById(`drive${driveNumber}`);
    const fileInput = document.getElementById(`disk${driveNumber}-image`);

    if (!drive || !fileInput) return;

    drive.addEventListener('click', () => {
        if (!muted) {
            speaker.start();
            unlockDiskAudio();
        }
        fileInput.click();
    });

    fileInput.addEventListener('change', async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;

        try {
            const image = new Uint8Array(await file.arrayBuffer());
            const info = disk2.mountDsk(driveNumber, image);
            disk2.installRom();
            drive.querySelector('.drive-text').textContent =
                `DiskII drive ${driveNumber}: ${file.name}`;
        } catch (error) {
            console.error('Disk mount failed', error);
            alert('Failed to load disk image. Invalid or corrupted .dsk / .do file.');
        }

        fileInput.value = '';
    });
}

connectDiskDrive(1);
connectDiskDrive(2);

function bootImage(buf)
{
    if (buf.length === 8192) {
        mem.loadRom(buf, 0xE000);
    } else if (buf.length === 12288) {
        mem.loadRom(buf, 0xD000);
    } else if (buf.length === 16384) {
        mem.loadRom(buf, 0xC000);
    } else {
        return false;
    }
    disk2.installRom();
    cpu.cpuInit();
    return true;
}

async function setModel(model)
{
    if (!window.askPowerCycle()) return
    currentModel = model;
    if (model === 'apple2a') {
        rom = romApple2a;
    } else if (model === 'apple2plus') {
        rom = romApple2Plus;
    } else {
        rom = romApple2;
    }
    try {
        localStorage.setItem('apple2-model', model);
    } catch(e) {}
    await window.restart();
}
window.setModel=setModel;

function frame() {
    if (powered) {
        const now = performance.now();
        let elapsed = now - lastCpuTime;
        lastCpuTime = now;
        if (elapsed > 100) elapsed = 100;
        if (elapsed < 0) elapsed = 0;
        cpuAccumulator += (elapsed / 1000) * CPU_HZ;
        if (cpuAccumulator > CPU_HZ * 0.1) cpuAccumulator = CPU_HZ * 0.1;
        const cyclesToRun = Math.floor(cpuAccumulator);
        let cycles = 0;
        
        while (cycles < cyclesToRun) {
            let stepCycles = 1;

            try {
                stepCycles = cpu.cpuStep() || 1;
            } catch (e) {
                console.error('CPU step failed, skipping', e);
                stepCycles = 1;
            }

            cycles += stepCycles;
            speaker.advance(stepCycles);
        }
        cpuAccumulator -= cycles;
        if (cpuAccumulator < 0) cpuAccumulator = 0;
        video.render();
    }
    requestAnimationFrame(frame);
}

function shaderLoop(now) {
    if (!powered) {
        requestAnimationFrame(shaderLoop);
        return;
    }

    if (sv) {
        const state = (video.text ? "T" : "G") + (video.hires ? "H" : "L") + (video.page || 1) + (video.mixed ? "M" : "");
        const stateChanged = state !== lastVideoState;

        if (stateChanged) {
            lastVideoState = state;
        }

        const want = video.isMono
            ? "CANVAS_RGB"
            : video.text ? "CANVAS_RGB" : "CANVAS_YUV";

        if (want !== currentDecoder) {
            currentDecoder = want;
            displayConfig.videoDecoder = want;

            if (video.isMono) {
                displayConfig.displayShadowMaskLevel = 0;
                displayConfig.displayScanlineLevel = 0;
                displayConfig.displayPersistence = 0;
            } else {
                displayConfig.displayShadowMaskLevel = 0.05;
                displayConfig.displayScanlineLevel = 0.05;
            }

            sv.displayConfiguration = displayConfig;
        }

        const sinceLast = now - lastShaderTime;
        const shouldRender = stateChanged || sinceLast >= shaderIntervalMs;
        if (shouldRender) {
            lastShaderTime = now;
            const t0 = performance.now();
            try {
                if (!padCanvas) {
                    padCanvas = document.createElement('canvas');
                    padCanvas.width = 592;
                    padCanvas.height = 416;
                    padCtx = padCanvas.getContext('2d', { willReadFrequently: true, alpha: false });
                }
                padCtx.fillStyle = "#000";
                padCtx.fillRect(0, 0, 592, 416);
                padCtx.drawImage(canvas, 16, 16);
                const imageData = padCtx.getImageData(0, 0, 592, 416);
                sv.image = new screenEmu.ImageInfo(imageData);
                sv.vsync();
            } catch (e) {
                console.warn('Shader render failed', e);
            }
            
            const dur = performance.now() - t0;
            shaderFrames++;
            shaderTimeTotal += dur;
            
            if (shaderFrames >= 30) {
                const avg = shaderTimeTotal / shaderFrames;  
                shaderFrames=0;
                shaderTimeTotal=0;
                
                if (avg > 20 && shaderIntervalMs < 1000 / 15) {
                    shaderIntervalMs = 1000 / 15;
                } else if (avg > 12 && shaderIntervalMs < 1000 / 20) {
                    shaderIntervalMs = 1000 / 20;
                } else if (avg < 8 && shaderIntervalMs > 1000 / 30) {
                    shaderIntervalMs = 1000 / 30;
                }
            }
        }
    }
    requestAnimationFrame(shaderLoop);
}

function applyDisplayMode(mode) {
    video.setMode(mode);

    const crtCanvas = document.getElementById('crt');
    const isMono = mode === 'mono';

    canvas.style.display = 'none';
    if (crtCanvas) {
        crtCanvas.style.display = 'block';
        crtCanvas.style.filter = isMono
            ? 'grayscale(1) sepia(1) hue-rotate(105deg) saturate(2.2) brightness(0.6) contrast(1.2)'
            : '';
    }

    currentDecoder = isMono
        ? "CANVAS_RGB"
        : video.text ? "CANVAS_RGB" : "CANVAS_YUV";

    if (displayConfig) {
        displayConfig.videoDecoder = currentDecoder;

        if (isMono) {
            displayConfig.displayShadowMaskLevel = 0;
            displayConfig.displayScanlineLevel = 0;
            displayConfig.displayPersistence = 0;
        } else {
            displayConfig.displayShadowMaskLevel = 0.05;
            displayConfig.displayScanlineLevel = 0.05;
        }

        if (sv) {
            sv.displayConfiguration = displayConfig;
        }
    }

    lastVideoState = "";
    video.render();
}

window.setDisplayMode = (mode) => {
    if (!powered) return;
    try {
        localStorage.setItem('apple2-display', mode);
    } catch(e) {}
    applyDisplayMode(mode);
};

async function init() {
    syncMuteButton();

    const crtCanvas = document.getElementById('crt');

    canvas.width = 560;
    canvas.height = 384;
    if (crtCanvas) {
        crtCanvas.width = 592;
        crtCanvas.height = 416;
    }

    try {
        if (crtCanvas && typeof screenEmu !== 'undefined') {
            sv = new screenEmu.ScreenView(crtCanvas);
            await sv.initOpenGL();
            displayConfig = new screenEmu.DisplayConfiguration();
            displayConfig.displayResolution = new screenEmu.Size(592, 416);
            displayConfig.videoDecoder = "CANVAS_YUV";
            sv.displayConfiguration = displayConfig;
        } else {
            sv = null;
        }
    } catch (e) {
        console.warn('ScreenView init failed, fallback to canvas', e);
        sv = null;
    }

    await applyDisplayMode(video.displayMode);

    lastCpuTime = performance.now();
    lastShaderTime = performance.now();
    frame();
    requestAnimationFrame(shaderLoop);

    let savedDisplay = 'color';
    try {
        savedDisplay = localStorage.getItem('apple2-display') || 'color';
    } catch(e) {}
    await applyDisplayMode(savedDisplay);

    //document.body.classList.add('power-off');
    window.setPower(true);

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            document.body.classList.add('ready');
        });
    });
}

init();
