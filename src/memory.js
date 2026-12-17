export class Memory {
    constructor() {
        this.ram = new Uint8Array(0x10000);

        this.ioRead=null; // C000-C0FF read hook
        this.ioWrite=null; // C000-C0FF write hook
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
    }

    garbage() {
        return (Math.random() * 0x100) & 0xFF;
    }
    
    readb(addr) {
        addr &= 0xFFFF;
        if (addr >= 0xC000 && addr <= 0xC0FF) {
            return this.ioRead ? this.ioRead(addr) : 0x00;
        }
        return this.ram[addr];
    }
    
    writeb(addr, val) {
        addr &= 0xFFFF;
        val &= 0xFF;
        
        if (addr >= 0xC000 && addr <= 0xC0FF) {
            if (this.ioWrite)
            {
                this.ioWrite(addr, val);
            }
            return;
        }
        
        this.ram[addr] = val;
    }
    
    loadRom(data, offset=0xD000) {
        for (let i=0; i<data.length; i++)
        {
            this.ram[offset+i] = data[i] & 0xFF;
        }
        return offset;
    }
    
    getState() {
        let s = '';
        for (let i=0; i < this.ram.length; i += 0x8000) {
            s += String.fromCharCode(...this.ram.subarray(i, i + 0x8000));
        }
        return {ram: btoa(s)};
    }
    setState(s) {
        const bin = atob(s.ram);
        for (let i=0; i<bin.length; i++) {
            this.ram[i] = bin.charCodeAt(i);
        }
    }
}
