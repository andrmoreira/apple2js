const CPU_HZ = 1_022_727; // NTSC Apple II CPU clock in Hz
const SPEAKER_LEVEL = 0.12;
const BUFFER_SIZE = 4096;

export class Speaker {
    context=null;
    node=null;
    gain=null;
    filter=null;
    state=0;
    level=0;
    lastSample=0;
    muted=false;
    samples=[];
    readIndex=0;
    cycleRemainder=0;
    sampleSum=0;

    start() {
        if (!this.context) {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            this.context = new AudioContext();
            this.gain = this.context.createGain();
            this.gain.gain.value = this.muted ? 0 : 1;
            this.gain.connect(this.context.destination);
            this.filter = this.context.createBiquadFilter();
            this.filter.type = 'lowpass';
            this.filter.frequency.value = 8000;
            this.filter.connect(this.gain);
            this.node = this.context.createScriptProcessor(BUFFER_SIZE, 0, 1);

            this.node.onaudioprocess = (event) => {
                const output = event.outputBuffer.getChannelData(0);

                for (let i=0; i < output.length; i++) {
                    if (this.readIndex < this.samples.length) {
                        this.lastSample = this.samples[this.readIndex++];
                    } else {
                        this.lastSample *= 0.9997;
                    }
                    output[i] = this.lastSample;
                }

                if (this.readIndex > 8192) {
                    this.samples = this.samples.slice(this.readIndex);
                    this.readIndex = 0;
                }
            };

            this.node.connect(this.filter);
        }

        if (this.context.state === 'suspended') {
            this.context.resume().catch(console.warn);
        }
    }

    setMuted(muted) {
        this.muted = muted;
        if (!this.gain) return;
        this.gain.gain.setTargetAtTime(muted ? 0 : 1, this.context.currentTime, 0.01);
    }

    toggle() {
        this.state ^= 1; // $C030 toggles the speaker phase
        this.level = this.state ? SPEAKER_LEVEL : -SPEAKER_LEVEL;
    }

    advance(cycles) {
        if (!this.context || this.context.state !== 'running') return;

        const cyclesPerSample = CPU_HZ / this.context.sampleRate; // Convert CPU time to audio samples

        while (cycles > 0) {
            const chunk = Math.min(cycles, cyclesPerSample - this.cycleRemainder);
            this.sampleSum += this.level * chunk;
            this.level *= Math.pow(0.9997, chunk / cyclesPerSample);
            this.cycleRemainder += chunk;
            cycles -= chunk;

            if (this.cycleRemainder >= cyclesPerSample) {
                this.samples.push(this.sampleSum / cyclesPerSample);
                this.sampleSum = 0;
                this.cycleRemainder = 0;
            }
        }
        
        // Drop stale samples if playback falls behind
        if (this.samples.length - this.readIndex > this.context.sampleRate) {
            this.samples = this.samples.slice(-this.context.sampleRate);
            this.readIndex = 0;
        }
    }
}
