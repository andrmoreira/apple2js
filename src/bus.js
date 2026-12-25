export class Bus {
    constructor(memory) {
        this.mem=memory;
        this.mem.ioRead = (a) => this.read(a);
        this.mem.ioWrite = (a, v) => this.write(a,v);
        
        this.key=0x00; // C000/C010

        this.hooks=[];
    }

    hookIO(start, end, fn) {
        this.hooks.push({start, end, fn});
    }
    
    read(addr) {
        addr &= 0xFFFF;
        if (addr === 0xC000) {
            return this.key;
        }
        if (addr === 0xC010) {
            this.key &= 0x7F;
            return 0x00;
        }
        // hooks $C050-$C057
        for (let h of this.hooks) {
            if (addr >= h.start && addr <= h.end) {
                let v = h.fn(addr);
                if (v !== undefined) return v;
            }
        }
        if (addr >= 0xC000 && addr <= 0xC0FF) {
            return 0x00;
        }
        if (addr >= 0xC100 && addr <= 0xCFFF) {
            return this.mem.slotRead ? this.mem.slotRead(addr) : 0x00;
        }
        return this.mem.readb(addr);
    }
    
    write(addr, val) {
        if (addr === 0xC010) {
            this.key &= 0x7F;
        }
        
        for (let h of this.hooks) {
            if (addr >= h.start && addr <= h.end) {
                h.fn(addr, val, true);
            }
        }
    }
    
    getState() {
        return {
            key: this.key
        };
    }
    
    setState(s) {
        this.key = s.key & 0xFF;
    }
}
