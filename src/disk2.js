/*
 * Portions derived from whscullin/apple2js:
 * https://github.com/whscullin/apple2js
 *
 * The MIT License (MIT)
 * Copyright (c) 2010-2021 Will Scullin and contributors
 */

// Geometry of a standard 5.25" DOS 3.3 disk
const SECTOR_BYTES=256;
const SECTORS_PER_TRACK=16;
const TRACK_BYTES=SECTOR_BYTES * SECTORS_PER_TRACK;
const TRACK_COUNT=35;

// Physical to logical sector mapping used by DOS 3.3.
const DOS_SECTOR_ORDER = [
    0x0, 0x7, 0xE, 0x6, 0xD, 0x5, 0xC, 0x4,
    0xB, 0x3, 0xA, 0x2, 0x9, 0x1, 0x8, 0xF
];
// 6-and-2 GCR translation table.
// Maps 6-bit values to disk bytes with sufficient
// flux transitions for reliable clock recovery.
const GCR_62 = [
    0x96, 0x97, 0x9A, 0x9B, 0x9D, 0x9E, 0x9F, 0xA6,
    0xA7, 0xAB, 0xAC, 0xAD, 0xAE, 0xAF, 0xB2, 0xB3,
    0xB4, 0xB5, 0xB6, 0xB7, 0xB9, 0xBA, 0xBB, 0xBC,
    0xBD, 0xBE, 0xBF, 0xCB, 0xCD, 0xCE, 0xCF, 0xD3,
    0xD6, 0xD7, 0xD9, 0xDA, 0xDB, 0xDC, 0xDD, 0xDE,
    0xDF, 0xE5, 0xE6, 0xE7, 0xE9, 0xEA, 0xEB, 0xEC,
    0xED, 0xEE, 0xEF, 0xF2, 0xF3, 0xF4, 0xF5, 0xF6,
    0xF7, 0xF9, 0xFA, 0xFB, 0xFC, 0xFD, 0xFE, 0xFF
];

// Boot code executed when the controller is selected.
// Loads track 0, sector 0 into $0800 and transfers control.
const BOOT_ROM_16 = new Uint8Array([
    0xA2,0x20,0xA0,0x00,0xA2,0x03,0x86,0x3C,
    0x8A,0x0A,0x24,0x3C,0xF0,0x10,0x05,0x3C,
    0x49,0xFF,0x29,0x7E,0xB0,0x08,0x4A,0xD0,
    0xFB,0x98,0x9D,0x56,0x03,0xC8,0xE8,0x10,
    0xE5,0x20,0x58,0xFF,0xBA,0xBD,0x00,0x01,
    0x0A,0x0A,0x0A,0x0A,0x85,0x2B,0xAA,0xBD,
    0x8E,0xC0,0xBD,0x8C,0xC0,0xBD,0x8A,0xC0,
    0xBD,0x89,0xC0,0xA0,0x50,0xBD,0x80,0xC0,
    0x98,0x29,0x03,0x0A,0x05,0x2B,0xAA,0xBD,
    0x81,0xC0,0xA9,0x56,0x20,0xA8,0xFC,0x88,
    0x10,0xEB,0x85,0x26,0x85,0x3D,0x85,0x41,
    0xA9,0x08,0x85,0x27,0x18,0x08,0xBD,0x8C,
    0xC0,0x10,0xFB,0x49,0xD5,0xD0,0xF7,0xBD,
    0x8C,0xC0,0x10,0xFB,0xC9,0xAA,0xD0,0xF3,
    0xEA,0xBD,0x8C,0xC0,0x10,0xFB,0xC9,0x96,
    0xF0,0x09,0x28,0x90,0xDF,0x49,0xAD,0xF0,
    0x25,0xD0,0xD9,0xA0,0x03,0x85,0x40,0xBD,
    0x8C,0xC0,0x10,0xFB,0x2A,0x85,0x3C,0xBD,
    0x8C,0xC0,0x10,0xFB,0x25,0x3C,0x88,0xD0,
    0xEC,0x28,0xC5,0x3D,0xD0,0xBE,0xA5,0x40,
    0xC5,0x41,0xD0,0xB8,0xB0,0xB7,0xA0,0x56,
    0x84,0x3C,0xBC,0x8C,0xC0,0x10,0xFB,0x59,
    0xD6,0x02,0xA4,0x3C,0x88,0x99,0x00,0x03,
    0xD0,0xEE,0x84,0x3C,0xBC,0x8C,0xC0,0x10,
    0xFB,0x59,0xD6,0x02,0xA4,0x3C,0x91,0x26,
    0xC8,0xD0,0xEF,0xBC,0x8C,0xC0,0x10,0xFB,
    0x59,0xD6,0x02,0xD0,0x87,0xA0,0x00,0xA2,
    0x56,0xCA,0x30,0xFB,0xB1,0x26,0x5E,0x00,
    0x03,0x2A,0x5E,0x00,0x03,0x2A,0x91,0x26,
    0xC8,0xD0,0xEE,0xE6,0x27,0xE6,0x3D,0xA5,
    0x3D,0xCD,0x00,0x08,0xA6,0x2B,0x90,0xDB,
    0x4C,0x01,0x08,0x00,0x00,0x00,0x00,0x00
]);

// Quarter-track movement by phase transition
const PHASE_DELTA = [
    [0, 1, 2, -1],
    [-1, 0, 1, 2],
    [-2, -1, 0, 1],
    [1, -2, -1, 0]
];

// Encodes a byte as two 4-and-4 nibbles for the address field.
function fourXfour(value)
{
    let high = value & 0xAA;
    let low = value & 0x55;

    high >>= 1;
    high |= 0xAA;
    low |= 0xAA;

    return [high, low];
}

// Encodes a 256-byte sector into GCR nibbles,
// including address field, data field and checksums.
function encodeSector(volume, track, sector, data) {
    if (data.length !== SECTOR_BYTES) {
        throw new Error('A disk sector must contain exactly 256 bytes.');
    }

    const output = [];
    const gap = sector === 0
        ? 0x80
        : (track === 0 ? 0x28 : 0x26);

    for (let i=0; i < gap; i++) {
        output.push(0xFF);
    }

    // Address field
    output.push(0xD5, 0xAA, 0x96);

    const addressChecksum = volume ^ track ^ sector;

    for (const value of [volume, track, sector, addressChecksum]) {
        output.push(...fourXfour(value));
    }

    output.push(0xDE, 0xAA, 0xEB);

    for (let i=0; i < 5; i++) {
        output.push(0xFF);
    }

    // Data field
    output.push(0xD5, 0xAA, 0xAD);

    const nibbles = new Uint8Array(0x156);
    let idx2 = 0x55;

    for (let idx6 = 0x101; idx6 >= 0; idx6--) {
        let value6 = data[idx6 & 0xFF];
        let value2 = nibbles[idx2];

        value2 = (value2 << 1) | (value6 & 1);
        value6 >>= 1;
        value2 = (value2 << 1) | (value6 & 1);
        value6 >>= 1;

        nibbles[0x56 + idx6] = value6;
        nibbles[idx2] = value2;

        idx2--;
        if (idx2 < 0) {
            idx2 = 0x55;
        }
    }

    let last = 0;

    for (let i=0; i < 0x156; i++) {
        const value = nibbles[i];
        output.push(GCR_62[last ^ value]);
        last = value;
    }

    // Data checksum and epilogue
    output.push(GCR_62[last]);
    output.push(0xDE, 0xAA, 0xEB, 0xFF);

    return output;
}

function makeNibbleTrack(image, trackNumber, volume) {
    const bytes = [];

    for (
        let physicalSector = 0;
        physicalSector < SECTORS_PER_TRACK;
        physicalSector++
    ) {
        const dosSector = DOS_SECTOR_ORDER[physicalSector];
        const offset =
            (trackNumber * SECTORS_PER_TRACK + dosSector) * SECTOR_BYTES;

        const sectorData = image.subarray(offset, offset + SECTOR_BYTES);

        bytes.push(
            ...encodeSector(volume, trackNumber, physicalSector, sectorData)
        );
    }

    return new Uint8Array(bytes);
}

class NibbleDiskDriver {
    constructor(driveNumber, drive, disk, controller, onDirty) {
        this.driveNumber = driveNumber;
        this.drive = drive;
        this.disk = disk;
        this.controller = controller;
        this.onDirty = onDirty;
        this.skip = 0;
        this.nibbleCount = 0;
    }

    isOn() {
        return this.controller.on &&
            this.controller.driveNo === this.driveNumber;
    }

    onQ6Low() {
        const drive = this.drive;
        const disk = this.disk;

        if (this.isOn() && (this.skip || this.controller.q7)) {
            const track = disk.tracks[drive.track >> 2];

            if (track && track.length > 0) {
                if (drive.head >= track.length) {
                    drive.head = 0;
                }

                if (this.controller.q7) {
                    if (!disk.readOnly && !drive.readOnly) {
                        track[drive.head] = this.controller.bus;
                        drive.dirty = true;
                        this.onDirty?.(this.driveNumber, true);
                    }
                } else {
                    this.controller.latch = track[drive.head];
                    this.nibbleCount++;
                }

                drive.head++;
            } else {
                this.controller.latch = 0;
            }
        } else {
            this.controller.latch = 0;
        }

        this.skip = (this.skip + 1) % 2;
    }

    onQ6High(readMode) {
        if (readMode && !this.controller.q7) {
            if (this.disk.readOnly || this.drive.readOnly) {
                this.controller.latch = 0xFF;
            } else {
                this.controller.latch >>= 1;
            }
        }
    }

    onDriveOn() {
        this.nibbleCount = 0;
    }

    onDriveOff() {}

    clampTrack() {
        const maxQuarterTrack = TRACK_COUNT * 4 - 1;
        this.drive.track = Math.max(
            0,
            Math.min(maxQuarterTrack, this.drive.track)
        );
    }
}

export class DiskII {
    constructor(memory, bus, callbacks = {}) {
        this.memory = memory;
        this.bus = bus;
        this.callbacks = callbacks;

        this.drives = {
            1: {
                track: 0,
                head: 0,
                phase: 0,
                readOnly: false,
                dirty: false
            },
            2: {
                track: 0,
                head: 0,
                phase: 0,
                readOnly: false,
                dirty: false
            }
        };
        this.disks = {
            1: null,
            2: null
        };
        this.drivers = {
            1: null,
            2: null
        };
        this.state = {
            bus: 0,
            latch: 0,
            driveNo: 1,
            on: false,
            q6: false,
            q7: false
        };

        this.offTimeout = null;

        this.bus.hookIO(
            0xC0E0,
            0xC0EF,
            (address, value, isWrite) => {
                if (isWrite) {
                    this.access(address & 0x0F, value);
                    return undefined;
                }

                return this.access(address & 0x0F);
            }
        );

        this.installRom();
    }

    installRom() {
        const prevRead = this.memory.slotRead;
        this.memory.slotRead = (addr) => {
            if (addr >= 0xC600 && addr <= 0xC6FF) {
                return BOOT_ROM_16[addr - 0xC600];
            }
            return prevRead ? prevRead(addr) : 0x00;
        };
    }

    mountDsk(driveNumber, source, volume = 0xFE) {
        this.validateDriveNumber(driveNumber);

        const image = source instanceof Uint8Array
            ? source
            : new Uint8Array(source);

        const expectedBytes = TRACK_COUNT * TRACK_BYTES;

        if (image.length !== expectedBytes) {
            throw new Error(
                `Invalid DOS 3.3 disk image size: ${image.length} bytes. ` +
                `Expected ${expectedBytes} bytes ` +
                '(35 tracks, 16 sectors per track).'
            );
        }

        const tracks = new Array(TRACK_COUNT);

        for (let track = 0; track < TRACK_COUNT; track++) {
            tracks[track] = makeNibbleTrack(
                image,
                track,
                volume & 0xFF
            );
        }

        const disk = {
            format: 'dos',
            volume: volume & 0xFF,
            readOnly: false,
            tracks
        };

        const drive = this.drives[driveNumber];
        drive.track = 0;
        drive.head = 0;
        drive.phase = 0;
        drive.readOnly = false;
        drive.dirty = false;

        this.disks[driveNumber] = disk;
        this.drivers[driveNumber] = new NibbleDiskDriver(
            driveNumber,
            drive,
            disk,
            this.state,
            this.callbacks.dirty
        );

        this.callbacks.diskInserted?.(driveNumber, disk);

        return {
            drive: driveNumber,
            tracks: tracks.length,
            bytes: image.length,
            format: 'dos'
        };
    }

    eject(driveNumber) {
        this.validateDriveNumber(driveNumber);

        const disk = this.disks[driveNumber];
        this.disks[driveNumber] = null;
        this.drivers[driveNumber] = null;

        const drive = this.drives[driveNumber];
        drive.head=0;
        drive.track=0;
        drive.dirty=false;

        this.callbacks.diskEjected?.(driveNumber, disk);
    }

    validateDriveNumber(driveNumber) {
        if (driveNumber !== 1 && driveNumber !== 2) {
            throw new Error('Drive number must be 1 or 2.');
        }
    }

    // Activates a stepper phase.
    // Movement depends on the previous phase, allowing
    // half-track and quarter-track positioning.
    // Ignored when the drive motor is off.
    setPhase(phase, on) {
        if (!this.state.on || !on) {
            return;
        }

        const drive = this.drives[this.state.driveNo];

        const delta = PHASE_DELTA[drive.phase][phase];
        
        if (delta !== 0) {
            this.callbacks.step?.();
        }

        drive.track += delta * 2;
        drive.phase = phase;
        
        const driver = this.drivers[this.state.driveNo];

        if (driver) {
            driver.clampTrack();
        } else {
            drive.track = Math.max(0, Math.min(139, drive.track));
        }
    }

    setMotorOffDelayed() {
        if (this.offTimeout !== null || !this.state.on) {
            return;
        }

        this.offTimeout = window.setTimeout(() => {
            this.offTimeout = null;

            if (!this.state.on) {
                return;
            }

            const driveNumber = this.state.driveNo;
            this.state.on = false;

            this.drivers[driveNumber]?.onDriveOff();
            this.callbacks.driveLight?.(driveNumber, false);
            this.callbacks.motorOff?.();
        }, 1000);
    }

    setMotorOn() {
        if (this.offTimeout !== null) {
            window.clearTimeout(this.offTimeout);
            this.offTimeout = null;
        }
        if (!this.state.on) {
            this.state.on = true;

            const driveNumber = this.state.driveNo;
            this.drivers[driveNumber]?.onDriveOn();
            this.callbacks.driveLight?.(driveNumber, true);
            this.callbacks.motorOn?.();
        }
    }

    selectDrive(driveNumber) {
        const oldDriveNumber = this.state.driveNo;

        if (oldDriveNumber === driveNumber) {
            return;
        }
        if (this.state.on) {
            this.callbacks.driveLight?.(oldDriveNumber, false);
        }

        this.state.driveNo = driveNumber;

        if (this.state.on) {
            this.drivers[driveNumber]?.onDriveOn();
            this.callbacks.driveLight?.(driveNumber, true);
        }
    }

    // Handles I/O accesses in the $C0E0-$C0EF range.
    // 'off' is the low nibble of the address.
    // Reads return the current data latch on even addresses.
    access(off, value) {
        const state = this.state;
        const isRead = value === undefined;

        switch (off & 0x0F) {
            // 0x0-0x7: Stepper phases 0-3, on/off
            case 0x0:
            case 0x1:
            case 0x2:
            case 0x3:
            case 0x4:
            case 0x5:
            case 0x6:
            case 0x7:
                this.setPhase((off >> 1) & 0x03, (off & 1) !== 0);
                break;
            case 0x8:    // 0x8: Motor off (delayed)
                this.setMotorOffDelayed();
                break;
            case 0x9:    // 0x9: Motor on
                this.setMotorOn();
                break;
            case 0xA:    // 0xA: Select drive 1
                this.selectDrive(1);
                break;
            case 0xB:    // 0xB: Select drive 2
                this.selectDrive(2);
                break;
            case 0xC: {  // 0xC: Q6 low, shift / read next nibble
                state.q6 = false;
                const driver = this.drivers[state.driveNo];

                if (driver) {
                    driver.onQ6Low();
                } else {
                    state.latch = 0;
                }
                break;
            }
            case 0xD: {  // 0xD: Q6 high, load / write
                state.q6 = true;
                const driver = this.drivers[state.driveNo];
                driver?.onQ6High(isRead);
                break;
            }
            case 0xE:    // 0xE: Q7 low, read mode
                state.q7 = false;
                break;
            case 0xF:    // 0xF: Q7 high, write mode
                state.q7 = true;
                break;
        }

        if (isRead) {
            // Even soft switches can return the data latch
            return (off & 1) === 0 ? state.latch : 0;
        }

        state.bus = value & 0xFF;
        return undefined;
    }
    
    exportDsk(driveNumber) {
        const disk = this.disks[driveNumber];
        if (!disk) return null;
    
        const INV = new Int16Array(256).fill(-1);
        GCR_62.forEach((v, i) => INV[v] = i);
        const out = new Uint8Array(TRACK_COUNT * TRACK_BYTES);
    
        for (let t=0; t < TRACK_COUNT; t++) {
            const trk = disk.tracks[t];
            const at = i => trk[(i % trk.length + trk.length) % trk.length];
    
            for (let i=0; i < trk.length; i++) {
                if (at(i) !== 0xD5 || at(i+1) !== 0xAA ||
                    at(i+2) !== 0x96) {
                    continue;
                }
                const dec44 = j => ((at(j) << 1) | 1) & at(j+1);
                const sector = dec44(i + 7);
                if (sector > 15) continue;
    
                let j=i + 11;
                while (!(at(j) === 0xD5 && at(j+1) === 0xAA &&
                    at(j+2) === 0xAD)) {
                    j++;
                }
                j += 3;
    
                const nib = new Uint8Array(0x156);
                let last = 0;
                for (let k=0; k < 0x156; k++) {
                    last ^= INV[at(j + k)];
                    nib[k] = last;
                }
    
                const dosSector = DOS_SECTOR_ORDER[sector];
                const base = (t * SECTORS_PER_TRACK + dosSector) * SECTOR_BYTES;
                for (let b=0; b < 256; b++) {
                    const lowNib = nib[b % 86];
                    const shift = b < 86 ? 0 : b < 172 ?2:4;
                    const low2 = (((lowNib >> shift) & 1) << 1) |
                                 ((lowNib >> (shift + 1)) & 1);
                    out[base + b] = (nib[0x56 + b] << 2) | low2;
                }
            }
        }
        return out;
    }

    reset() {
        if (this.offTimeout !== null) {
            window.clearTimeout(this.offTimeout);
            this.offTimeout = null;
        }
        if (this.state.on) {
            this.callbacks.driveLight?.(this.state.driveNo, false);
            this.callbacks.motorOff?.();
            this.drivers[this.state.driveNo]?.onDriveOff();
        }

        this.state.on=false;
        this.state.q6=false;
        this.state.q7=false;
        this.state.driveNo=1;
        this.state.latch=0;
        this.state.bus=0;
    }

    // Save State
    getState() {
        const enc = (u8) => {
            let s = '';
            for (let i=0; i<u8.length; i += 0x8000) {
                s += String.fromCharCode(
                    ...u8.subarray(i, i + 0x8000)
                );
            }
            return btoa(s);
        };
        const saveDisk = (d) => d ? {
            format: d.format,
            volume: d.volume,
            readOnly: d.readOnly,
            tracks: d.tracks.map(enc)
        } : null;

        return {
            drives: JSON.parse(
                JSON.stringify(this.drives)
            ),
            disks: {
                1: saveDisk(this.disks[1]),
                2: saveDisk(this.disks[2])
            },
            state: { ...this.state },
            driver: {
                1: this.drivers[1] ? {
                    skip: this.drivers[1].skip,
                    nibbleCount: this.drivers[1].nibbleCount
                } : null,
                2: this.drivers[2] ? {
                    skip: this.drivers[2].skip,
                    nibbleCount: this.drivers[2].nibbleCount
                } : null,
            }
        };
    }

    setState(s) {
        const dec = (b64) => {
            const bin = atob(b64);
            const out = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) {
                out[i] = bin.charCodeAt(i);
            }
            return out;
        };
        const loadDisk = (sd) => sd ? {
            format: sd.format,
            volume: sd.volume,
            readOnly: sd.readOnly,
            tracks: sd.tracks.map(dec)
        } : null;

        this.drives = JSON.parse(
            JSON.stringify(s.drives)
        );
        this.state = { ...s.state };
        this.disks = {
            1: loadDisk(s.disks[1]),
            2: loadDisk(s.disks[2])
        };
        for (const n of [1, 2]) {
            this.drivers[n] = this.disks[n]
                ? new NibbleDiskDriver(
                    n,
                    this.drives[n],
                    this.disks[n],
                    this.state,
                    this.callbacks.dirty
                )
                : null;
            if (this.drivers[n] && s.driver[n]) {
                this.drivers[n].skip = s.driver[n].skip;
                this.drivers[n].nibbleCount = s.driver[n].nibbleCount;
            }
        }
    }
}
