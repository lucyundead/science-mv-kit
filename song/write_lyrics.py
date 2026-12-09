"""Write ../lyrics.txt and the lyrics block of ../suno/suno_input.txt from score.json, so neither drifts from the score.

  python write_lyrics.py      (after score.py)
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
NOTES = {"verse1": "Week 1: how do we know? light and measurement",
         "verse2": "Week 2: star formation; Week 3: why stars shine", "chorus1": "measurement and uncertainty",
         "verse3": "Week 4: lives and deaths of stars, elements; Week 5: the Milky Way",
         "verse4": "Week 6: galaxies; Week 7: black holes", "chorus2": "how do we know what emits no light?",
         "verse5": "Week 8: the dark universe; Week 9: cosmology",
         "verse6": "softer. Week 10: exoplanets; Week 11: Earth, Venus, Mars", "pre": "Week 12: AI for astronomy",
         "final": "a whole step up; open questions, passed to the class"}
NAMES = {"verse1": "Verse 1", "verse2": "Verse 2", "chorus1": "Chorus", "verse3": "Verse 3", "verse4": "Verse 4",
         "chorus2": "Chorus", "verse5": "Verse 5", "verse6": "Verse 6", "pre": "Verse 7", "final": "Final Chorus"}
SUNO_TAGS = {"verse1": "[Verse 1]", "verse2": "[Verse 2]", "chorus1": "[Chorus]", "verse3": "[Verse 3]",
             "verse4": "[Verse 4]", "chorus2": "[Chorus]", "verse5": "[Verse 5]", "verse6": "[Verse 6, soft]",
             "pre": "[Pre-Chorus, building]", "final": "[Final Chorus, key change up]"}


def blocks(lines, header, tag, zh_join):
    out, cur = [], None
    for L in lines:
        if L["section"] != cur:
            cur = L["section"]
            out += ["", header(cur, tag)]
        out.append(L["text"].replace(" ", "") if zh_join and L["lang"] == "zh" else L["text"])
    return out


def main():
    s = json.load(open(os.path.join(HERE, "score.json"), encoding="utf-8"))
    head = ["Read the Light",
            "a song for a high-school Introduction to Astronomy (12 weeks), sung by Light; the last MV of the series",
            "104 BPM, G major (final chorus a whole step up, A major), about 5:28",
            "Each verse line = 2 bars (about 4.6 s). Sources for every line: docs/LYRIC_FACTS.md",
            "Written from song/score.py by song/write_lyrics.py", "", "", "[Intro]  (4 bars)", ""]
    txt = head + blocks(s["lines"], lambda c, t: f"[{NAMES[c]}]  ({NOTES[c]})", None, True) + ["", "[Outro]  (2 bars)", ""]
    open(os.path.join(HERE, "..", "lyrics.txt"), "w", encoding="utf-8").write("\n".join(txt))
    sheet_path = os.path.join(HERE, "..", "suno", "suno_input.txt")
    sheet = open(sheet_path, encoding="utf-8").read()
    pre = sheet.split("=== Lyrics ===", 1)[0]
    lyr = ["=== Lyrics ===", "[Intro]"] + blocks(s["lines"], lambda c, t: SUNO_TAGS[c], None, True) + ["", "[Outro]", ""]
    open(sheet_path, "w", encoding="utf-8").write(pre + "\n".join(lyr))
    print("wrote lyrics.txt and the sheet's lyrics block")


if __name__ == "__main__":
    main()
