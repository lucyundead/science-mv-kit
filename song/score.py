"""The song as data: tempo, sections, chords, and every sung syllable with its note.

Everything downstream (vocal synthesis, instrumental, mix, lyric timing for the video)
reads this file, so the word timings in data/lyrics.json are exact by construction.

"Read the Light" -- Light sings a 12-week high-school Introduction to Astronomy, one or two weeks per verse; the
chorus asks "how do you know?". Original lyrics and music, 2026. Every line's source is in docs/LYRIC_FACTS.md
(keys V1.1 ... FC.3). Built on the song tools of "Twenty Times Around".
"""
import json
import re

BPM = 104.0
BEAT = 60.0 / BPM
BAR = 4 * BEAT
KEY = "G major"
KEYS = {"final": "A major", "outro": "A major"}  # the final chorus lifts a whole step; the outro stays there

# (name, bars). "pre" is lyric Verse 7 (AI, Week 12): it builds like a pre-chorus into the key change.
SECTIONS = [
    ("intro", 4), ("verse1", 16),                        # Week 1: light and measurement
    ("verse2", 16), ("chorus1", 8),                      # Weeks 2-3: star formation, why stars shine
    ("verse3", 20), ("verse4", 16), ("chorus2", 8),      # Weeks 4-5 (10 lines), Weeks 6-7
    ("verse5", 16), ("verse6", 16),                      # Weeks 8-9; Weeks 10-11 (soft)
    ("pre", 8),                                          # Week 12, builds into the lift
    ("final", 12), ("outro", 2),                         # a whole step up; the tag
]
TAIL_BARS = 2  # reverb ring-out after the last bar

CHORDS = {  # one chord per bar; a full section name wins over its family
    "intro": "G D Em C",
    "verse": "G D Em C",                                  # I V vi IV
    "chorus": "C G D Em C G D D",
    "pre": "Em C G D C D E E",                            # E = V of A: the pivot into the lift
    "final": "D A E F#m D A E E D A E A",                 # A major
    "outro": "A A",
}

NOTE_RE = re.compile(r"^([A-G])(#|b)?(-?\d)$")
SEMI = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi(n: str) -> int:
    m = NOTE_RE.match(n)
    assert m, n
    s = SEMI[m[1]] + {"#": 1, "b": -1, None: 0}[m[2]]
    return 12 * (int(m[3]) + 1) + s


# Rhythm templates: onsets in beats from the line's first bar (negative = pickup); the last value is the final
# note's length. A line ends by beat 7.5 so the next line's pickup can start there.
T14 = ([-0.5 + 0.5 * i for i in range(14)], 1.5)   # iambic fourteener: stresses on the beats


def split(k):
    """A 15-syllable line: T14 with syllable k+1 squeezed in a sixteenth after syllable k (ra-di-o, Gal-ax-y's)."""
    on = T14[0][:k + 1] + [T14[0][k] + 0.25] + T14[0][k + 1:]
    return (on, 1.5)


T15_OBAF = ([0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 4.5, 5, 5.5, 6, 6.25, 6.5, 7], 0.5)   # seven letters, then the rest
T13_DISC = ([-0.5, 0, 0.5, 1, 1.5, 2, 2.5, 3.5, 4, 4.5, 5, 6, 6.5], 1.0)        # "the discs spin round ..."
T15_ELL = ([-0.5, 0, 0.5, 1, 1.5, 1.75, 2, 2.5, 2.75, 3, 4, 4.5, 5, 5.5, 6], 1.5)  # "smooth el-LIP-ti-cals"
T15_LONG = ([-0.5, 0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6], 1.5)  # "long af-ter, the fog"

# verse melodies on T14, stresses on the beats as chord tones. GD* over G|D (I-V), EC* over Em|C (vi-IV)
GD1 = "D4 G4 A4 B4 A4 G4 E4 D4 E4 F#4 G4 A4 B4 A4"
GD2 = "B3 D4 G4 B4 D5 B4 A4 G4 A4 A4 B4 A4 F#4 D4"
GD3 = "D4 B4 A4 G4 A4 B4 D5 D5 C5 A4 G4 F#4 E4 D4"
GD4 = "E4 D4 E4 G4 A4 B4 A4 G4 E4 F#4 G4 A4 G4 F#4"
EC1 = "B3 E4 F#4 G4 F#4 E4 D4 B3 D4 E4 D4 C4 D4 E4"
EC2 = "G4 B4 A4 G4 A4 B4 C5 B4 A4 G4 A4 G4 E4 G4"
EC3 = "E4 G4 B4 E5 D5 B4 A4 G4 A4 G4 E4 E4 D4 C4"
CD1 = "E4 G4 E4 C4 E4 G4 A4 G4 F#4 A4 F#4 D4 E4 F#4"     # pre, over C|D
EE1 = "B3 E4 G#4 B4 A4 G#4 F#4 E4 F#4 G#4 A4 B4 C#5 B4"  # pre, over E|E (V of A), leads into the lift


def fit(mel: str, n: int) -> str:
    """A 14-note melody stretched or cut to n notes near the line's end (repeat or drop the 12th note)."""
    m = mel.split()
    while len(m) < n:
        m.insert(12, m[11])
    while len(m) > n:
        del m[11]
    return " ".join(m)


# the chorus hook (lines 1 and 2 are the same in every chorus), over C|G and D|Em
C1 = ("How do you know? You read my light:", "G4 A4 B4 C5 A4 B4 C5 D5", ([0, 0.5, 1, 2, 3.5, 4, 4.5, 5], 2.5))
C2 = ("each col-our, line and shift I car-ry through the night.", "D5 D5 C5 A4 G4 A4 B4 D5 C5 B4 A4 G4",
      ([-0.5 + 0.5 * i for i in range(12)], 2.5))
R10 = ([-0.5 + 0.5 * i for i in range(10)], 3.5)   # chorus lines 3-4: stresses on beats 0-4, the last held
C3M = "G4 E5 D5 C5 B4 C5 D5 E5 D5 D5"               # over C|G
C4M = "A4 A4 F#4 A4 B4 D5 C5 A4 G4 A4"              # over D|D


def up2(mel: str) -> str:
    """The melody a whole step up (for the final chorus in A major)."""
    names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    return " ".join(names[(midi(n) + 2) % 12] + str((midi(n) + 2) // 12 - 1) for n in mel.split())


# Speakable text for the demo voice (American Kokoro) where the British spelling or a symbol would be misread
SAY = {"colour": "color", "centre": "center", "kilometres": "kilometers", "Webb's": "Webb's"}
SAY_LINE = {"O, B, A, F, G, K, M; main se-quence: the heav-y shine blue.":
            "Oh, bee, ay, eff, gee, kay, em; main sequence: the heavy shine blue."}

V = "lead"
# (section, bar within section, syllabified text, melody, rhythm, part, lang)
# '-' splits syllables inside a word; 'shown=sung-syl-la-bles' sings a token that is written another way.
LINES = [
    # verse 1, Week 1 [V1.1-V1.8]
    ("verse1", 0, "The old-est sci-ence start-ed when you watched me come and go;", GD1, T14, V, "en"),
    ("verse1", 2, "eight min-utes from the Sun to you; from stars, years long a-go.", EC1, T14, V, "en"),
    ("verse1", 4, "From ra-di-o to gam-ma rays, your eyes see just a slice;", GD2, T14, V, "en"),
    ("verse1", 6, "a cool star glows like em-bers, red; a hot one, blue as ice.", EC2, T14, V, "en"),
    ("verse1", 8, "Dark lines a-cross my rain-bow name the at-oms that I passed;", GD3, T14, V, "en"),
    ("verse1", 10, "red shifts a-way, blue shifts to you; the size tells you how fast.", EC3, T14, V, "en"),
    ("verse1", 12, "Big mir-rors gath-er more of me from stars both dim and far;", GD4, T14, V, "en"),
    ("verse1", 14, "as Earth goes round, the par-al-lax will tell how far they are.", EC1, T14, V, "en"),
    # verse 2, Weeks 2-3 [V2.1-V2.8]
    ("verse2", 0, "When grav-i-ty beats pres-sure back, a cold cloud starts to fall,", GD1, T14, V, "en"),
    ("verse2", 2, "and breaks in clumps, so most stars start as sib-lings, big and small.", EC1, T14, V, "en"),
    ("verse2", 4, "Each new-born star grows in a disc, shoots jets; dust blocks the view,", GD2, T14, V, "en"),
    ("verse2", 6, "but in the in-fra-red I pass, so Webb can see right through.", EC2, T14, V, "en"),
    ("verse2", 8, "Then weight pulls in and pres-sure push-es out: the two hold tight;", GD3, T14, V, "en"),
    ("verse2", 10, "four hy-dro-gens make he-li-um; lost mass be-comes my light.", EC3, T14, V, "en"),
    ("verse2", 12, "Out of the Sun I zig-zag for an age, then boil up through;", GD4, T14, V, "en"),
    # the seven letters walk down from hot to cool
    ("verse2", 14, "O, B, A, F, G, K, M; main se-quence: the heav-y shine blue.",
     "B4 A4 G4 F#4 E4 D4 B3 E4 G4 G4 A4 C5 B4 A4 G4", T15_OBAF, V, "en"),
    # chorus 1: measurement and uncertainty [C1.3]
    ("chorus1", 0, *C1, "chorus", "en"),
    ("chorus1", 2, *C2, "chorus", "en"),
    ("chorus1", 4, "You mea-sure, and you show how sure you are;", C3M, R10, "chorus", "en"),
    ("chorus1", 6, "that's how a point of light be-comes a star.", C4M, R10, "chorus", "en"),
    # verse 3, Weeks 4-5 [V3.1-V3.10]
    ("verse3", 0, "Our Sun will swell up red, and then fuse he-li-um as well,", GD1, T14, V, "en"),
    ("verse3", 2, "and leave a white dwarf, Earth-sized,=Earth-sized glow-ing in a cast-off=cast-off shell.", EC1, T14,
     V, "en"),
    ("verse3", 4, "A heav-y star builds up to i-ron, then its core falls in;", GD2, T14, V, "en"),
    ("verse3", 6, "it blows a-part; a neu-tron star, a ci-ty wide, may spin.", EC2, T14, V, "en"),
    ("verse3", 8, "The i-ron in your blood was forged in blasts where stars were torn,", GD3, T14, V, "en"),
    ("verse3", 10, "some gold from neu-tron stars that crashed: most of you was star-born.=star-born", EC3, T14, V,
     "en"),
    ("verse3", 12, "Our Mil-ky Way: a barred, flat disc, a bulge, a ha-lo wide;", GD4, T14, V, "en"),
    ("verse3", 14, "young stars shine blue a-long the arms; the old-est roam out-side.", EC1, T14, V, "en"),
    ("verse3", 16, "The Sun goes round the cen-tre once a quarter-billion=quar-ter-bil-lion years;", GD1, T14, V,
     "en"),
    ("verse3", 18, "you map it from in-side; through dust, my ra-di-o light ap-pears.", fit(EC2, 15), split(10),
     V, "en"),
    # verse 4, Weeks 6-7 [V4.1-V4.8]
    ("verse4", 0, "Be-yond, I show smooth el-lip-ti-cals, neat spi-rals, rag-ged forms;", fit(GD1, 15), T15_ELL,
     V, "en"),
    ("verse4", 2, "the discs spin round in or-der; in big smooth ones, stars swarm.", fit(EC1, 13), T13_DISC,
     V, "en"),
    ("verse4", 4, "My col-our tells: blue ones make stars; red ones are low on gas;", GD2, T14, V, "en"),
    ("verse4", 6, "most big ones hide, at heart, a black hole that tracks the bulge's=bul-ges mass.", fit(EC2, 15),
     split(8), V, "en"),
    ("verse4", 8, "Just crush a star down small un-til es-cape speed beats my own:", GD3, T14, V, "en"),
    ("verse4", 10, "the Sun, at three kil-o-me-tres: a black hole, dark, a-lone.", EC3, T14, V, "en"),
    ("verse4", 12, "Stars race a-round our Gal-ax-y's heart: four mil-lion suns of dark;", fit(GD4, 15), split(6),
     V, "en"),
    ("verse4", 14, "a tel-e-scope as wide as Earth then caught its shad-ow's mark.", EC1, T14, V, "en"),
    # chorus 2: how do we know what emits no light? [C2.3, C2.4]
    ("chorus2", 0, *C1, "chorus", "en"),
    ("chorus2", 2, *C2, "chorus", "en"),
    ("chorus2", 4, "Where I can't leave, you weigh what swings out-side,", C3M, R10, "chorus", "en"),
    ("chorus2", 6, "and hear the rip-ples when black holes col-lide.", C4M, R10, "chorus", "en"),
    # verse 5, Weeks 8-9 [V5.1-V5.8]
    ("verse5", 0, "Far stars and clus-ter gal-ax-ies move too fast for at-oms' weight;", fit(GD1, 15), split(6),
     V, "en"),
    ("verse5", 2, "I bend round five times more, un-seen: dark mat-ter's hid-den freight.", EC1, T14, V, "en"),
    ("verse5", 4, "Ex-plod-ing white dwarfs, near-ly twins, look faint-er than they should:", GD2, T14, V, "en"),
    ("verse5", 6, "ex-pan-sion's speed-ing up: dark en-er-gy, not un-der-stood.", EC2, T14, V, "en"),
    ("verse5", 8, "The far-ther out, the fast-er off: it's space that's stretch-ing me;", GD3, T14, V, "en"),
    ("verse5", 10, "thir-teen point eight bil-lion years back: a hot, bright, fog-gy sea.", EC3, T14, V, "en"),
    ("verse5", 12, "The first few min-utes made a quar-ter he-li-um, as fore-told;", fit(GD4, 15), split(10),
     V, "en"),
    ("verse5", 14, "long af-ter, the fog cleared, I flew free: I'm mi-cro-waves now, cold.", fit(EC1, 15),
     T15_LONG, V, "en"),
    # verse 6, soft, Weeks 10-11 [V6.1-V6.8]
    ("verse6", 0, "A plan-et's tran-sit dims my glow; a wob-ble shows its pull:", GD1, T14, "soft", "en"),
    ("verse6", 2, "hot Ju-pi-ters, super-Earths:=su-per-Earths six thou-sand worlds; the sky is full.", fit(EC1, 15),
     split(2), "soft", "en"),
    ("verse6", 4, "I pass through their thin air, and gas-es leave their marks on me;", GD2, T14, "soft", "en"),
    ("verse6", 6, "one faint gas line won't prove there's life: rule out what else could be.", EC2, T14, "soft", "en"),
    ("verse6", 8, "Back home, hot Ve-nus ran a-way: its green-house could melt lead;", GD3, T14, "soft", "en"),
    ("verse6", 10, "small Mars went cold; its mag-net died, air thinned, its riv-ers dead.", EC3, T14, "soft", "en"),
    ("verse6", 12, "Earth's drift-ing plates re-cy-cle car-bon, and its o-ceans stay:", GD4, T14, "soft", "en"),
    ("verse6", 14, "right dis-tance is-n't all; the rocks and air must have their say.", EC1, T14, "soft", "en"),
    # lyric verse 7 (section "pre"), Week 12 [V7.1-V7.4]; chords Em|C, G|D, C|D, E|E
    ("pre", 0, "Now tel-e-scopes send floods of me, too man-y for your eyes;", EC2, T14, V, "en"),
    ("pre", 2, "ma-chines can sort the gal-ax-ies and flag the odd sur-prise.", GD3, T14, V, "en"),
    ("pre", 4, "They cop-y all your da-ta's bi-as; wrong can sound so sure,", CD1, T14, V, "en"),
    ("pre", 6, "so check the source, re-run the code, and keep the sci-ence pure.", EE1, T14, V, "en"),
    # final chorus, a whole step up (A major): open questions [FC.3], then the tag back to line 1
    ("final", 0, C1[0], up2(C1[1]), C1[2], "chorus", "en"),
    ("final", 2, C2[0], up2(C2[1]), C2[2], "chorus", "en"),
    ("final", 4, "Of all there is, ninety-five=nine-ty-five per-cent's un-known;", up2("G4 E5 D5 C5 C5 B4 C5 B4 B4 A4 B4"),
     ([-0.5, 0, 0.5, 1, 2, 2.5, 3, 3.5, 4, 4.5, 5], 2.5), "chorus", "en"),
    ("final", 6, "the big-gest ques-tions now are yours to own.", up2(C4M), R10, "chorus", "en"),
    ("final", 8, "Look up, and read the light:", up2("E5 E5 C5 B4 C5 D5"), ([0, 1, 2, 2.5, 3, 4], 3.5),
     "chorus", "en"),
    ("final", 10, "the old-est sci-ence starts a-gain to-night.", up2("D4 A4 B4 A4 G4 F#4 G4 A4 B4 G4"),
     ([-0.5 + 0.5 * i for i in range(10)], 5.5), "chorus", "en"),
]


def hz(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


CHORD_TONES = {  # root-position triads as semitones above the root, plus the root's pitch class
    "C": (0, (0, 4, 7)), "D": (2, (0, 4, 7)), "A": (9, (0, 4, 7)), "Bm": (11, (0, 3, 7)), "G": (7, (0, 4, 7)), "Em": (4, (0, 3, 7)),
    "F#m": (6, (0, 3, 7)), "E": (4, (0, 4, 7)), "B": (11, (0, 4, 7)), "C#m": (1, (0, 3, 7)),
}
RANGE = {"G major": (57, 76), "A major": (59, 78)}  # A3..E5, and B3..F#5 after the lift


def key_of(section: str) -> str:
    return KEYS.get(section, KEY)


def section_starts():
    out, b = {}, 0
    for name, n in SECTIONS:
        out[name] = (b, n)
        b += n
    return out, b


def chord_track():
    """[(bar index, chord name, section)] for every bar of the song."""
    starts, _ = section_starts()
    track = []
    for name, (b0, n) in starts.items():
        seq = CHORDS.get(name, CHORDS.get(re.sub(r"\d$", "", name))).split()
        for i in range(n):
            track.append((b0 + i, seq[i % len(seq)], name))
    return track


def is_han(c: str) -> bool:
    return "一" <= c <= "鿿"


def syllabify(text: str, lang: str):
    """'ten kel-vin deep,' -> words [(display, [syllables])]. 'shown=sung-syl' shows one spelling and sings another."""
    words = []
    for tok in text.split():
        if lang == "zh":
            words.append((tok, [c for c in tok if is_han(c)]))
            continue
        disp, sung = tok.split("=", 1) if "=" in tok else (tok.replace("-", ""), tok)
        core = re.sub(r"[^\w'\-]|[\d_]", "", sung)   # letters (accents kept), apostrophes, syllable hyphens
        words.append((disp, [s for s in core.split("-") if s]))
    return words


def say(words, lang: str) -> str:
    """The line as the demo voice should speak it."""
    if lang == "zh":
        return "".join(d for d, _ in words)
    out = []
    for d, _ in words:
        core = re.sub(r"[^\w]", "", d)
        out.append(d.replace(core, SAY[core]) if core in SAY else d)
    return " ".join(out)


def build():
    starts, total_bars = section_starts()
    lines = []
    for li, (sec, bar, text, mel, (onsets, last), part, lang) in enumerate(LINES):
        b0 = starts[sec][0] + bar
        notes = mel.split()
        words = syllabify(text, lang)
        nsyl = sum(len(s) for _, s in words)
        assert nsyl == len(notes) == len(onsets), (text, nsyl, len(notes), len(onsets))
        assert all(ss for _, ss in words), text  # every word is sung
        t_line = b0 * BAR
        syls, k = [], 0
        for wi, (disp, ss) in enumerate(words):
            for si, s in enumerate(ss):
                on = t_line + onsets[k] * BEAT
                nxt = t_line + onsets[k + 1] * BEAT if k + 1 < len(onsets) else on + last * BEAT
                syls.append(dict(word=wi, syl=si, text=s, t=round(on, 4), dur=round(nxt - on, 4),
                                 midi=midi(notes[k]), note=notes[k]))
                k += 1
        lines.append(dict(i=li, section=sec, part=part, lang=lang, text=" ".join(d for d, _ in words),
                          say=SAY_LINE.get(text, say(words, lang)), words=[d for d, _ in words], syls=syls, bar=b0))
    return dict(bpm=BPM, beat=BEAT, bar=BAR, key=KEY, total_bars=total_bars,
                duration=round((total_bars + TAIL_BARS) * BAR, 4),
                sections=[dict(name=n, start=round(b * BAR, 4), end=round((b + k) * BAR, 4), bars=k, key=key_of(n))
                          for n, (b, k) in starts.items()],
                chords=[dict(bar=b, chord=c, section=s) for b, c, s in chord_track()],
                lines=lines)


if __name__ == "__main__":
    s = build()
    # every line's notes must sit in time order and not overlap the next line
    for a, b in zip(s["lines"], s["lines"][1:]):
        end = a["syls"][-1]["t"] + a["syls"][-1]["dur"]
        assert end <= b["syls"][0]["t"] + 1e-3, (a["text"], b["text"])
    # sung notes on the beat should be chord tones; print the exceptions for a by-ear check
    chord = {c["bar"]: c["chord"] for c in s["chords"]}
    for L in s["lines"]:
        lo, hi = RANGE[key_of(L["section"])]
        for q in L["syls"]:
            beat = q["t"] / BEAT
            if abs(beat - round(beat)) < 1e-6:
                ch = chord[int(round(beat) // 4)]
                root, tri = CHORD_TONES[ch]
                if (q["midi"] - root) % 12 not in tri:
                    print(f"  off-chord on beat: {q['note']} on {ch}  '{q['text']}' in '{L['text'][:40]}'")
            assert lo <= q["midi"] <= hi, (q, L["text"])
    json.dump(s, open(__file__.replace("score.py", "score.json"), "w"), indent=1, ensure_ascii=False)
    print(f"{len(s['lines'])} lines, {sum(len(l['syls']) for l in s['lines'])} syllables, "
          f"{s['total_bars']} bars, {s['duration']:.2f} s")
