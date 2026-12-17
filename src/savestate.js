export function createSave(emu, name)
{
    return {
        magic: 'APPLE2JS-SAVE',
        name: name || '',
        cpu: emu.cpu.getState(),
        mem: emu.mem.getState(),
        video: emu.video.getState(),
        bus: emu.bus.getState(),
        disk2: emu.disk2.getState(),
    };
}

export function loadSave(emu, save)
{
    if (!save || save.magic !== 'APPLE2JS-SAVE') {
        return false;
    }
    emu.cpu.setState(save.cpu);
    emu.mem.setState(save.mem);
    emu.video.setState(save.video);
    emu.bus.setState(save.bus);
    emu.disk2.setState(save.disk2);
    emu.video.render();
    return true;
}

export function saveToSlot(emu, slot, name) {
    localStorage.setItem(
        'apple2-save-' + slot,
        JSON.stringify(createSave(emu, name))
    );
    alert('Saved!');
}

export function loadFromSlot(emu, slot)
{
    const raw = localStorage.getItem('apple2-save-' + slot);
    if (!raw) {
        alert('No save found!');
        return false;
    }
    const ok = loadSave(emu, JSON.parse(raw));
    if (ok) {
        alert('Loaded!');
    } else {
        alert('Load failed!');
    }
    return ok;
}
