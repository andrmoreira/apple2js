export class Memory {
    constructor() {
        this.ram = new Uint8Array(0xC000);
        this.rom = new Uint8Array(0x3000);
        this.lcB1 = new Uint8Array(0x1000);
        this.lcB2 = new Uint8Array(0x1000);
        this.lcHi = new Uint8Array(0x2000);

        this.lcR=false;
        this.lcB2On=true;
        this.lcW=false;
        this.lcPre=false;

        this.ioRead=null;
        this.ioWrite=null;
        this.slotRead=null; // $C100-$CFFF
        this.slotWrite=null;
        this.powerOn();
    }

    powerOn() {
        for (let idx=0; idx < 0xC000; idx++) {
            this.ram[idx] = (idx & 0x02) ? 0x00 : 0xFF;
        }

        for (let idx=0; idx < 0xC000; idx += 0x200) {
            this.ram[idx + 0x28]=this.garbage();
            this.ram[idx + 0x29]=this.garbage();
            this.ram[idx + 0x68]=this.garbage();
            this.ram[idx + 0x69]=this.garbage();
        }

        this.lcR = false;
        this.lcB2On = true;
        this.lcW = false;
        this.lcPre = false;
    }

    garbage() {
        return (Math.random() * 0x100) & 0xFF;
    }

    lcSw(addr, isWrite) {
        const reg = addr & 0x0F;
        const bank = reg & 0x03;
        const b1 = (reg & 0x08) !== 0;
        const odd = (reg & 0x01) !== 0;

        this.lcB2On = !b1;
        this.lcR = (bank === 0 || bank === 3);

        if (odd) {
            if (!isWrite) {
                if (this.lcPre) this.lcW = true;
                this.lcPre = true;
            }
        } else {
            this.lcW = false;
            this.lcPre = false;
        }
    }
    
    readb(addr) {
        addr &= 0xFFFF;
        if (addr >= 0xC000 && addr <= 0xC0FF) {
            if (addr >= 0xC080 && addr <= 0xC08F) {
                this.lcSw(addr, false);
                return this.ioRead ? this.ioRead(addr) : 0x00;
            }
            return this.ioRead ? this.ioRead(addr) : 0x00;
        }
        if (addr >= 0xC100 && addr <= 0xCFFF) {
            return this.slotRead ? this.slotRead(addr) : 0x00;
        }
        if (addr >= 0xD000) {
            if (this.lcR) {
                if (addr < 0xE000) {
                    const b = this.lcB2On ? this.lcB2 : this.lcB1;
                    return b[addr - 0xD000];
                }
                return this.lcHi[addr - 0xE000];
            }
            return this.rom[addr - 0xD000];
        }
        return this.ram[addr];
    }
    
    writeb(addr, val) {
        addr &= 0xFFFF;
        val &= 0xFF;
        
        if (addr >= 0xC000 && addr <= 0xC0FF) {
            if (addr >= 0xC080 && addr <= 0xC08F) {
                this.lcSw(addr, true);
                if (this.ioWrite) this.ioWrite(addr, val);
                return;
            }
            if (this.ioWrite)
            {
                this.ioWrite(addr, val);
            }
            return;
        }
        if (addr >= 0xC100 && addr <= 0xCFFF) {
            if (this.slotWrite)
            {
                this.slotWrite(addr, val);
            }
            return;
        }
        if (addr >= 0xD000) {
            if (this.lcW) {
                if (addr < 0xE000) {
                    const b = this.lcB2On ? this.lcB2 : this.lcB1;
                    b[addr - 0xD000] = val;
                } else {
                    this.lcHi[addr - 0xE000] = val;
                }
            }
            return;
        }
        
        this.ram[addr] = val;
    }
    
    loadRom(data, offset=0xD000) {
        for (let i=0; i<data.length; i++)
        {
            const addr = offset + i;
            if (addr >= 0xD000 && addr < 0x10000) {
                this.rom[addr - 0xD000] = data[i] & 0xFF;
            }
        }
        return offset;
    }
    
    getState() {
        const pack = (arr) => {
            let s = '';
            for (let i=0; i < arr.length; i += 0x8000) {
                s += String.fromCharCode(...arr.subarray(i, i + 0x8000));
            }
            return btoa(s);
        };
        return {
            ram: pack(this.ram),
            rom: pack(this.rom),
            lcB1: pack(this.lcB1),
            lcB2: pack(this.lcB2),
            lcHi: pack(this.lcHi),
            lcR: this.lcR,
            lcB2On: this.lcB2On,
            lcW: this.lcW,
            lcPre: this.lcPre
        };
    }
    setState(s) {
        const unpack = (b64, arr) => {
            if (!b64) return;
            const bin = atob(b64);
            for (let i=0; i<bin.length && i<arr.length; i++) {
                arr[i] = bin.charCodeAt(i);
            }
        };
        unpack(s.ram, this.ram);
        unpack(s.rom, this.rom);
        unpack(s.lcB1, this.lcB1);
        unpack(s.lcB2, this.lcB2);
        unpack(s.lcHi, this.lcHi);
        this.lcR = Boolean(s.lcR);
        this.lcB2On = s.lcB2On !== undefined ? Boolean(s.lcB2On) : true;
        this.lcW = Boolean(s.lcW);
        this.lcPre = Boolean(s.lcPre);
    }
}