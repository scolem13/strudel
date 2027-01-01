// presets.js: the presets of the pedal pages, written by scripts/get-pedals.cjs. pedal -> name -> knobs that differ from their defaults
globalThis.FxPresets = {
 "grainstring": {
  "Drifting cloud": {
   "rate": 0.9,
   "place": 0.12,
   "placeS": 0.72,
   "length": 0.62,
   "shape": 0.5,
   "repeats": 0.3,
   "mix": 0.65,
   "room": 0.5
  },
  "Sparkle an octave up": {
   "rate": 0.88,
   "place": 0.08,
   "placeS": 0.7,
   "length": 0.52,
   "shape": 0.2,
   "pitch": 0.917,
   "pitchS": 0.3,
   "repeats": 0.35,
   "mix": 0.55,
   "room": 0.55
  },
  "Slow and backwards": {
   "quality": 2,
   "rate": 0.82,
   "place": 0.1,
   "placeS": 0.65,
   "length": 0.2,
   "shape": 0.7,
   "repeats": 0.3,
   "mix": 0.7,
   "room": 0.45
  },
  "Stutter on the beat": {
   "clockin": 5,
   "rate": 0,
   "place": 0.06,
   "length": 0.5,
   "shape": 0.05,
   "repeats": 0.1,
   "mix": 0.7,
   "room": 0.1
  },
  "Worn tape echo": {
   "quality": 3,
   "rate": 0.28,
   "place": 0,
   "length": 1,
   "shape": 0,
   "repeats": 0.55,
   "mix": 0.5,
   "room": 0.25
  },
  "Echoes in eighths": {
   "clockin": 3,
   "rate": 0.5,
   "place": 0.13,
   "length": 1,
   "shape": 0.15,
   "repeats": 0.4,
   "mix": 0.5,
   "room": 0.15
  },
  "Early sampler": {
   "quality": 1,
   "rate": 0.33,
   "place": 0.05,
   "placeS": 0.6,
   "length": 0.45,
   "shape": 0.05,
   "pitch": 0.0833,
   "repeats": 0.5,
   "mix": 0.6,
   "room": 0.15
  },
  "Built-in waves": {
   "source": 1,
   "rate": 0.8,
   "place": 0.3,
   "placeS": 0.72,
   "length": 0.68,
   "shape": 0.5,
   "pitch": 0.3,
   "pitchS": 0.32,
   "repeats": 0.2,
   "mix": 0.6,
   "room": 0.6
  }
 },
 "grains": {
  "Slow cloud": {
   "mode": 0,
   "position": 0.25,
   "size": 0.7,
   "density": 0.82,
   "texture": 0.75,
   "mix": 0.6,
   "spread": 0.8,
   "feedback": 0.2,
   "reverb": 0.45
  },
  "High shimmer": {
   "mode": 0,
   "position": 0.15,
   "size": 0.6,
   "pitch": 0.933,
   "density": 0.85,
   "texture": 0.95,
   "mix": 0.5,
   "spread": 1,
   "feedback": 0.45,
   "reverb": 0.6
  },
  "Steady ticking": {
   "mode": 0,
   "position": 0.1,
   "size": 0.2,
   "density": 0.25,
   "texture": 0.1,
   "mix": 0.6,
   "spread": 0.9,
   "feedback": 0.1,
   "reverb": 0.15
  },
  "Stretched time": {
   "mode": 1,
   "position": 0.4,
   "size": 0.7,
   "density": 0.3,
   "texture": 0.5,
   "mix": 0.65,
   "spread": 0,
   "feedback": 0.2,
   "reverb": 0.3
  },
  "Echo an octave down": {
   "mode": 2,
   "position": 0.35,
   "size": 0.7,
   "pitch": 0.067,
   "density": 0.3,
   "texture": 0.45,
   "mix": 0.5,
   "feedback": 0.5,
   "reverb": 0.25
  },
  "Long worn memory": {
   "mode": 0,
   "quality": 3,
   "position": 0.6,
   "size": 0.85,
   "density": 0.8,
   "texture": 0.6,
   "mix": 0.6,
   "spread": 0.7,
   "feedback": 0.35,
   "reverb": 0.3
  },
  "Glass choir": {
   "mode": 3,
   "quality": 0,
   "position": 0.5,
   "size": 0.5,
   "density": 0.85,
   "texture": 0.5,
   "mix": 0.7,
   "feedback": 0.2,
   "reverb": 0.5
  },
  "Robot spectrum": {
   "mode": 3,
   "quality": 0,
   "position": 0,
   "size": 0.3,
   "density": 0.4,
   "texture": 0.12,
   "mix": 0.8,
   "feedback": 0,
   "reverb": 0.1
  }
 },
 "livingloop": {
  "Plain looper": {},
  "Sinks an octave each time round": {
   "mode": 1,
   "kindA": 5,
   "knobA": -0.3333333333333333,
   "kindB": 2,
   "knobB": -0.3,
   "repeats": 0.85
  },
  "Backwards layers": {
   "mode": 1,
   "kindA": 0,
   "knobA": -0.5,
   "repeats": 1
  },
  "Old tape wearing out": {
   "mode": 1,
   "stability": 0.5,
   "repeats": 0.9,
   "after": 1
  },
  "Broken into pieces": {
   "kindA": 1,
   "knobA": 0.5,
   "kindB": 1,
   "knobB": 0.6
  },
  "Fifths and octaves": {
   "mode": 1,
   "kindA": 1,
   "knobA": -0.3,
   "kindB": 0,
   "knobB": 0.625,
   "repeats": 0.7
  },
  "Loop hides while you play": {
   "kindB": 5,
   "knobB": 0.4
  },
  "Slow bending filter": {
   "kindB": 2,
   "knobB": -0.1,
   "r_knobB": 1,
   "rmode": 2,
   "rsecs": 12,
   "rtop": 0
  },
  "One-shot sampler": {
   "mode": 2,
   "kindA": 4,
   "knobA": 0.75,
   "kindB": 4,
   "knobB": -0.3
  }
 },
 "memorydelay": {
  "Clean echo": {
   "size": 0.45,
   "repeats": 0.4
  },
  "Each echo lower": {
   "size": 0.6,
   "repeats": 0.75,
   "mod": 1,
   "modify": 0.4,
   "route": 0
  },
  "Backwards echo": {
   "size": 0.9,
   "repeats": 0.35,
   "mod": 4,
   "modify": -0.5,
   "route": 1
  },
  "Tape that forgets its shape": {
   "size": 0.5,
   "repeats": 0.85,
   "mod": 2,
   "modify": 0.5,
   "route": 0
  },
  "Memories drift in": {
   "size": 0.6,
   "repeats": 0.5,
   "scan": 0.65,
   "spread": 0.12
  },
  "Always looking back": {
   "size": 1.2,
   "repeats": 0.55,
   "scan": 1,
   "spread": 0.2,
   "mod": 5,
   "modify": -0.3
  },
  "Wash": {
   "size": 0.22,
   "repeats": 0.85,
   "spread": 0.08,
   "route": 2,
   "mod": 5,
   "modify": 0.15,
   "level": 0.6
  },
  "Slow pile of sound": {
   "size": 8,
   "repeats": 0.9,
   "mod": 6,
   "modify": 0.3,
   "route": 0
  }
 },
 "threeheads": {
  "Plain echo": {
   "mode": 0,
   "dir1": 0.5,
   "len": 4,
   "fbk": 0.4,
   "mix": 0.4
  },
  "Backwards echo": {
   "mode": 0,
   "dir1": -0.5,
   "len": 3,
   "fbk": 0.35,
   "mix": 0.5
  },
  "Octave up in the echo": {
   "mode": 0,
   "dir1": 1,
   "len": 3,
   "fbk": 0.45,
   "quant": 2,
   "lp": 5000
  },
  "Seasick": {
   "mode": 0,
   "dir1": 0.5,
   "len": 6,
   "fbk": 0.3,
   "lfoRate": 1.2,
   "lfoDepth": 0.05,
   "mix": 0.5
  },
  "Every note jumps": {
   "mode": 0,
   "dir1": -0.25,
   "len": 2,
   "fbk": 0.5,
   "sens": 0.6,
   "dist": 0.3
  },
  "Random slices": {
   "mode": 1,
   "dir1": 0.5,
   "slice": 0.18,
   "rand": 1,
   "mix": 0.6
  },
  "Stammer on the first note": {
   "mode": 1,
   "dir1": 0.75,
   "quant": 1,
   "slice": 0.3,
   "rand": 0,
   "mix": 0.6
  },
  "Three octaves": {
   "mode": 2,
   "dir1": 0.5,
   "dir2": 1,
   "dir3": 0.25,
   "heads": 2,
   "quant": 2,
   "mix": 0.6
  },
  "Stepping heads": {
   "mode": 2,
   "dir1": 0.5,
   "dir2": 1,
   "dir3": -0.5,
   "heads": 2,
   "quant": 2,
   "stepHeads": 2,
   "stepRate": 3,
   "stepVar": 0.6,
   "mix": 0.6
  }
 },
 "tworooms": {
  "First try": {
   "loop": 1,
   "wmode": 0,
   "time": 0.6,
   "mod": 0.85,
   "route": 1,
   "clock": 32000,
   "mix": 0.55
  },
  "Loop underwater": {
   "loop": 1,
   "clock": 12000,
   "wmode": 0,
   "time": 0.75,
   "mod": 1,
   "route": 2,
   "lmode": 2,
   "len": 0.55,
   "lmod": 0.7,
   "mix": 0.6
  },
  "Slow zoom": {
   "loop": 1,
   "clock": 48000,
   "wmode": 0,
   "time": 0.7,
   "mod": 0.9,
   "lmode": 2,
   "len": 0.35,
   "lmod": 0.7,
   "route": 2,
   "direct": 0.3,
   "mix": 0.55
  },
  "Touch to hold": {
   "loop": 1,
   "lmode": 0,
   "len": 0.45,
   "lmod": 0.75,
   "wmode": 1,
   "time": 0.7,
   "mod": 0.45,
   "route": 2,
   "spread": 1,
   "miso": 1,
   "mix": 0.5
  },
  "Two ways at once": {
   "loop": 1,
   "lmode": 1,
   "lmod": 0.72,
   "spread": 1,
   "miso": 1,
   "wmode": 0,
   "time": 0.5,
   "mod": 0.7,
   "clock": 24000,
   "direct": 0.5,
   "mix": 0.5
  },
  "Harmony that follows": {
   "loop": 0,
   "wmode": 2,
   "time": 0.82,
   "mod": 0.8999999999999999,
   "clock": 48000,
   "mix": 0.45
  },
  "Echoes in step": {
   "loop": 1,
   "sync": 2,
   "wmode": 1,
   "time": 0.55,
   "mod": 0.6,
   "route": 1,
   "lmod": 0.72,
   "clock": 32000,
   "mix": 0.5
  },
  "Clock wandering": {
   "loop": 1,
   "ramp": 1,
   "rclock": 1,
   "wave": 3,
   "rspeed": 0.5,
   "sweep": 0,
   "clock": 48000,
   "wmode": 0,
   "time": 0.6,
   "mod": 0.8,
   "mix": 0.6
  }
 },
 "looporhold": {
  "Hold that chord": {
   "mode": 5,
   "control": 0.5,
   "on": 1,
   "rate": 32000
  },
  "Tide": {
   "mode": 4,
   "control": 0.35,
   "on": 1,
   "rate": 24000
  },
  "Small bright loop": {
   "mode": 0,
   "control": 0.55,
   "on": 1,
   "rate": 40000
  },
  "Beat repeat": {
   "mode": 0,
   "tap": 1,
   "control": 0.4,
   "on": 1,
   "rate": 32000
  },
  "Slow and far away": {
   "mode": 1,
   "control": 0.36,
   "on": 1,
   "rate": 14000
  },
  "Broken echo": {
   "mode": 2,
   "control": 0.45,
   "on": 1,
   "rec": 1,
   "rate": 26000
  },
  "Tape running back": {
   "mode": 3,
   "control": 0.4375,
   "on": 1,
   "rate": 20000
  },
  "Flickering pad": {
   "mode": 7,
   "control": 0.7,
   "on": 1,
   "rate": 30000
  }
 },
 "twinloops": {
  "Two plain loopers": {},
  "Second loop half speed": {
   "spon2": 1,
   "speed2": 4,
   "wait": 1
  },
  "Backwards under forwards": {
   "spon2": 1,
   "speed2": 2,
   "fxon2": 1,
   "fx2": 3,
   "ca2": 0.8,
   "cb2": 0.5
  },
  "Slices that slide": {
   "slon1": 1,
   "slen1": 0.35,
   "sst1": 0.2,
   "slon2": 1,
   "slen2": 0.5,
   "sst2": 0.6,
   "spread": 1
  },
  "Stretched canopy": {
   "fxon1": 1,
   "fx1": 0,
   "ca1": 0.4,
   "cb1": 0.2,
   "fxon2": 1,
   "fx2": 0,
   "ca2": 0.7,
   "cb2": 0.35,
   "spread": 1
  },
  "One feeds the other": {
   "in2": 1,
   "fxon1": 1,
   "fx1": 4,
   "ca1": 0.8,
   "cb1": 0.6,
   "spon2": 1,
   "speed2": 4
  },
  "Disintegrating": {
   "fade1": 0.75,
   "fade2": 0.75,
   "fxon1": 1,
   "fx1": 2,
   "ca1": 0.5,
   "cb1": 0.55,
   "fd1": 1
  }
 },
 "timebend": {
  "Half speed": {
   "speed": 0.5
  },
  "Everything backward": {
   "speed": -1
  },
  "Octave above, with you": {
   "pitch": 12,
   "blend": 0.5
  },
  "Slow motion": {
   "time": 0.4,
   "blend": 0.7
  },
  "Skipping disc": {
   "rand": 0.3
  },
  "Shuffled": {
   "rand": 1,
   "pitch": 12,
   "speed": 0.7,
   "blend": 0.7
  },
  "Tape stop (Effect off, then on)": {
   "speed": 0,
   "blend": 1
  },
  "Octave stack (Hold)": {
   "hold": 0,
   "pitch": 12,
   "blend": 0.6
  },
  "Answer backward (Hold)": {
   "hold": 2,
   "dir": 2,
   "blend": 0.6
  }
 },
 "graindelay": {
  "Clean delay": {
   "mode": 0,
   "param": 1,
   "chop": 0.4,
   "delay": 0.4,
   "fdbk": 0.4,
   "blend": 0.4
  },
  "Drips": {
   "mode": 0,
   "param": 0.25,
   "chop": 0.15,
   "delay": 0.5,
   "fdbk": 0.5,
   "spread": 0.8
  },
  "Slow sand": {
   "mode": 1,
   "param": 0.25,
   "chop": 0.3,
   "delay": 1.5,
   "blend": 0.5
  },
  "Some go backward": {
   "mode": 2,
   "param": 0.4,
   "chop": 0.35,
   "delay": 0.5,
   "fdbk": 0.4
  },
  "Octaves at random": {
   "mode": 3,
   "param": 0.6,
   "quant": 4,
   "chop": 0.32,
   "delay": 0.4,
   "fdbk": 0.4,
   "spread": 0.6
  },
  "Scattered": {
   "mode": 4,
   "param": 0.8,
   "chop": 0.25,
   "delay": 0.8,
   "fdbk": 0.4,
   "spread": 0.8
  },
  "Twelve strings": {
   "mode": 5,
   "param": 0.15,
   "pitch": 12,
   "chop": 0.3,
   "blend": 0.4
  },
  "Climbing": {
   "mode": 6,
   "param": 0.35,
   "pitch": 7,
   "chop": 0.2,
   "fdbk": 0.3,
   "blend": 0.5
  },
  "Freezes when you rest": {
   "mode": 0,
   "param": 1,
   "chop": 0.8,
   "delay": 0.4,
   "blend": 0.5
  }
 },
 "freezesynth": {
  "Pulsing": {
   "mode": 2,
   "level": 0,
   "effect": 0.5,
   "attack": 0,
   "decay": 1,
   "thresh": 0.75,
   "gliss": 0.6,
   "fx": 9,
   "rate": 0.7,
   "depth": 0.9
  },
  "Gliding echoes": {
   "mode": 2,
   "level": 0,
   "effect": 0.5,
   "attack": 0,
   "decay": 1,
   "thresh": 0.75,
   "gliss": 0.6,
   "fx": 2,
   "rate": 0.57,
   "depth": 0.75
  },
  "Wide guitar": {
   "mode": 4,
   "level": 0,
   "effect": 0.8,
   "fx": 1,
   "rate": 0.37,
   "depth": 0.65
  },
  "Wavering pad": {
   "mode": 2,
   "level": 0,
   "effect": 0.5,
   "attack": 0.43,
   "decay": 0.77,
   "thresh": 0.75,
   "layer": 0.28,
   "gliss": 0.77,
   "fx": 6,
   "rate": 0.5,
   "depth": 0.3
  },
  "Filtered synth": {
   "mode": 2,
   "level": 0,
   "effect": 0.6,
   "attack": 0,
   "decay": 1,
   "thresh": 0.75,
   "gliss": 0.22,
   "fx": 11,
   "rate": 0.5,
   "depth": 0.65
  },
  "Drone under a tune": {
   "mode": 3,
   "level": 0.7,
   "effect": 0.4,
   "attack": 0.5,
   "decay": 1,
   "layer": 0,
   "gliss": 0.4
  },
  "Piling up": {
   "mode": 2,
   "level": 0.5,
   "effect": 0.35,
   "attack": 0.4,
   "decay": 0.8,
   "layer": 0.85,
   "fx": 7,
   "rate": 0.3,
   "depth": 0.5
  }
 },
 "sustainpedal": {
  "Natural": {
   "blend": 0.5,
   "rise": 0.12,
   "tail": 0.25,
   "sustain": 0.5
  },
  "Fast": {
   "blend": 0.5,
   "rise": 0,
   "tail": 0,
   "sustain": 1
  },
  "Dreamy": {
   "blend": 0.5,
   "rise": 0.7,
   "tail": 0.7,
   "sustain": 1
  },
  "Stays until the next press": {
   "blend": 0.5,
   "rise": 0.1,
   "tail": 1,
   "sustain": 1,
   "mode": 1,
   "limit": 1
  },
  "Five-note choir": {
   "blend": 0.4,
   "rise": 0.35,
   "tail": 1,
   "sustain": 1,
   "mode": 1,
   "limit": 5
  }
 },
 "worntape": {
  "A tape from the attic": {
   "wow": 0.35,
   "flutter": 0.25,
   "model": 4,
   "sat": 0.35,
   "failure": 0.15,
   "noise": 1,
   "hiss": 0.45,
   "mech": 0
  },
  "Third copy of a video": {
   "wow": 0.4,
   "flutter": 0.35,
   "model": 3,
   "sat": 0.3,
   "failure": 0.35,
   "noise": 1,
   "mech": -0.6,
   "hiss": 0.5
  },
  "Four-track, half speed": {
   "wow": 0.3,
   "flutter": 0.12,
   "model": 5,
   "sat": 0.55,
   "failure": 0.05
  },
  "Toy with a microphone": {
   "wow": 0.2,
   "flutter": 0.55,
   "model": 9,
   "sat": 0.5,
   "failure": 0.3,
   "volume": 1.2
  },
  "Melted in the sun": {
   "wow": 1,
   "flutter": 0.3,
   "model": 11,
   "sat": 0.4,
   "failure": 0.5,
   "spread": 1
  },
  "Two broken decks": {
   "wow": 0.3,
   "flutter": 0.3,
   "model": 10,
   "sat": 0.3,
   "failure": 0.8,
   "spread": 1,
   "miso": 1,
   "blend": 1
  },
  "Imaginary machine": {
   "classic": 1,
   "wow": 0.45,
   "flutter": 0.3,
   "lp": 2600,
   "gen": 9000,
   "hp": 180,
   "spread": 1,
   "miso": 1
  },
  "The filter breathes": {
   "classic": 1,
   "wow": 0.25,
   "flutter": 0.15,
   "lp": 6000,
   "gen": 30000,
   "hp": 60,
   "ramp": 2,
   "rampspeed": 0.3,
   "r_model": 1
  }
 },
 "badconnection": {
  "Song file from 1998": {
   "loss": 0.55,
   "speed": 0.6,
   "verb": 0.1
  },
  "Call from a tunnel": {
   "loss": 0.75,
   "speed": 0.55,
   "packets": 2,
   "filter": 0.55,
   "freq": 1300,
   "slope": 1,
   "verb": 0.15
  },
  "Skipping stream": {
   "loss": 0.7,
   "speed": 0.75,
   "packets": 0,
   "spread": 1,
   "verb": 0.2
  },
  "Underwater choir": {
   "loss": 0.8,
   "speed": 0.15,
   "verb": 0.75,
   "decay": 0.7,
   "slow": 1,
   "weighting": 0
  },
  "Only the leftovers": {
   "loss": 0.65,
   "speed": 0.7,
   "mode": 0,
   "autogain": 0.8,
   "verb": 0.3
  },
  "Unsteady clock": {
   "loss": 0.6,
   "speed": 0.5,
   "mode": 2,
   "verb": 0.25,
   "spread": 1
  },
  "Radio dial": {
   "loss": 0.45,
   "speed": 0.5,
   "filter": 0.8,
   "freq": 2500,
   "slope": 2,
   "ramp": 2,
   "rampspeed": 0.35,
   "r_freq": 1,
   "verb": 0.3
  },
  "Pad to freeze": {
   "loss": 0.4,
   "speed": 0.3,
   "verb": 0.6,
   "decay": 0.8,
   "prepost": 1,
   "freezer": 0.6
  }
 },
 "fourblocks": {
  "Warm start": {
   "c_fx": 1,
   "c_amount": 0.45,
   "m_fx": 0,
   "m_rate": 0.3,
   "m_amount": 0.35,
   "d_fx": 2,
   "d_time": 0.4,
   "d_amount": 0.3,
   "t_fx": 5
  },
  "Worn cassette song": {
   "c_fx": 0,
   "c_amount": 0.2,
   "c_tilt": 0.4,
   "m_fx": 1,
   "m_rate": 0.4,
   "m_amount": 0.25,
   "m_drift": 0.7,
   "d_fx": 1,
   "d_time": 0.55,
   "d_amount": 0.4,
   "d_drift": 0.4,
   "t_fx": 2,
   "t_amount": 0.5
  },
  "Fuzz in a cloud": {
   "c_fx": 2,
   "c_amount": 0.55,
   "m_fx": 2,
   "m_rate": 0.3,
   "m_amount": 0.6,
   "d_fx": 2,
   "d_time": 0.85,
   "d_amount": 0.5,
   "d_drift": 0.3,
   "t_fx": 0,
   "t_amount": 0.4
  },
  "Slow swells": {
   "c_fx": 4,
   "c_amount": 0.45,
   "c_sens": 0.6,
   "m_fx": 0,
   "m_rate": 0.5,
   "m_amount": 0.7,
   "m_drift": 0.3,
   "d_fx": 2,
   "d_time": 0.8,
   "d_amount": 0.6,
   "d_drift": 0.3,
   "t_fx": 5
  },
  "Chopped loop": {
   "c_fx": 1,
   "c_amount": 0.3,
   "m_fx": 3,
   "m_rate": 0.6363636363636364,
   "m_amount": 0.85,
   "d_fx": 3,
   "d_time": 0.5,
   "d_amount": 0.7,
   "d_drift": 0.5,
   "t_fx": 1,
   "t_amount": 0.35,
   "sync": 1,
   "order": 5
  },
  "Backwards an octave up": {
   "c_fx": 5,
   "m_fx": 1,
   "m_rate": 0.4,
   "m_amount": 0.2,
   "d_fx": 4,
   "d_time": 1,
   "d_amount": 0.5,
   "t_fx": 0,
   "t_amount": 0.42
  },
  "Howling at the radio": {
   "c_fx": 3,
   "c_tilt": 0.45,
   "c_amount": 0.35,
   "m_fx": 5,
   "d_fx": 0,
   "d_time": 0.4,
   "d_amount": 0.45,
   "d_drift": 0.3,
   "t_fx": 4,
   "t_amount": 0.5,
   "mix": 0.8
  },
  "Failing motor": {
   "c_fx": 0,
   "c_amount": 0.35,
   "m_fx": 4,
   "m_rate": 0,
   "m_amount": 0.35,
   "m_drift": 0.25,
   "d_fx": 1,
   "d_time": 0.5,
   "d_amount": 0.45,
   "t_fx": 3,
   "t_amount": 0.45
  }
 }
};
