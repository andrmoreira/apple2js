import {saveToSlot,loadFromSlot} from './savestate.js';

let emulatorRef = null;

export function setEmulatorForModal(emu) {
    emulatorRef = emu;
}

export function openSaveModal(mode)
{
    const modal = document.getElementById('save-modal');
    document.getElementById('save-title').textContent = mode;
    modal.hidden = false;

    document.querySelectorAll('.save-slot').forEach((btn) => {
        const slot = btn.dataset.slot;
        const raw = localStorage.getItem('apple2-save-' + slot);
        const name = raw ? JSON.parse(raw).name || '' : '';
        btn.textContent = `${name || 'Empty'} - save ${slot}`;
        btn.onclick = () => {
            if (mode === 'save') {
                const newName = prompt('Save name?');
                if (newName === null) return;
                saveToSlot(emulatorRef, slot, newName);
            } else {
                loadFromSlot(emulatorRef, slot);
            }
            modal.hidden = true;
        };
    });

    document.getElementById('save-close').onclick = () => {
        modal.hidden = true;
    };

    modal.onclick = (e) => {
        if (e.target === modal) {
            modal.hidden = true;
        }
    };
}
