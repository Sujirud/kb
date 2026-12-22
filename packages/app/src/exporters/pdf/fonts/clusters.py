"""Makes the fonts of the PDF from the app's: python3 clusters.py, with fontTools and HarfBuzz's hb-shape installed.

A PDF holds glyphs, and a reader copies text out of it by what each glyph stands for. Typst ties a whole Thai syllable
to the glyph of its consonant and sets the marks as glyphs of their own, so copied text loses letters, repeats them or
gains spaces. Each font here has one more glyph for every Thai consonant with its marks, which stands for exactly those
letters. It is built from the font's own outlines where HarfBuzz puts them, so text looks and measures the same.

The licence, packages/app/public/assets/fonts/OFL-BaiJamjuree.txt, allows changed copies and reserves no font name.
"""

import json
import subprocess
from pathlib import Path

from fontTools.otlLib.builder import buildLigatureSubstSubtable
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables import otTables
from fontTools.ttLib.tables._g_l_y_f import ROUND_XY_TO_GRID, Glyph, GlyphComponent

HERE = Path(__file__).parent
APP_FONTS = HERE / '../../../../public/assets/fonts'
STYLES = ['Regular', 'Italic', 'SemiBold', 'Bold']

CONSONANTS = [chr(code) for code in range(0x0E01, 0x0E2F)]
ABOVE = 'ัิีึื็ํ'
BELOW = 'ฺุู'
TONES = '่้๊๋์'
SARA_AM = 'ำ'
MARKS = [
    *(vowel + tone for vowel in ABOVE + BELOW for tone in ['', *TONES]),
    *TONES,
    SARA_AM,
    *(tone + SARA_AM for tone in TONES[:4]),
]


def shape(path, texts):
    """The glyphs HarfBuzz sets each text with, and where it puts them."""
    command = ['hb-shape', str(path), '--output-format=json', '--no-clusters']
    out = subprocess.run(command, input='\n'.join(texts), capture_output=True, text=True, check=True).stdout
    return [json.loads(line) for line in out.splitlines()]


def as_shaped(text):
    """The letters as the Thai shaper hands them to the font: sara am split, its circle in front of the tone."""
    return text[0] + 'ํ' + text[1:-1] + 'า' if text.endswith(SARA_AM) else text


def composite(run, glyf):
    """One glyph that draws a run of glyphs in their places, and its width."""
    glyph = Glyph()
    glyph.numberOfContours = -1
    glyph.components = []
    x = 0
    for shaped in run:
        if glyf[shaped['g']].numberOfContours != 0:
            part = GlyphComponent()
            part.glyphName, part.x, part.y = shaped['g'], x + shaped['dx'], shaped['dy']
            part.flags = ROUND_XY_TO_GRID
            glyph.components.append(part)
        x += shaped['ax']
    return glyph, x


def add_clusters(font, path):
    """Adds the glyphs; returns their ligature rules, and their names by the first glyph each is drawn from."""
    cmap, glyf, metrics = font.getBestCmap(), font['glyf'], font['hmtx'].metrics
    texts = [consonant + marks for consonant in CONSONANTS for marks in MARKS]
    ligatures, by_first = {}, {}
    for text, run in zip(texts, shape(path, texts), strict=True):
        letters = as_shaped(text)
        if any(ord(letter) not in cmap for letter in letters):
            continue
        name = 'uni' + ''.join(f'{ord(letter):04X}' for letter in text) + '.cluster'
        glyf.glyphs[name], width = composite(run, glyf)
        metrics[name] = (width, 0)
        ligatures[tuple(cmap[ord(letter)] for letter in letters)] = name
        by_first.setdefault(run[0]['g'], []).append(name)
    names = list(ligatures.values())
    font.setGlyphOrder(font.getGlyphOrder() + names)
    glyf.glyphOrder = font.getGlyphOrder()
    for name in names:
        glyf[name].recalcBounds(glyf)
        metrics[name] = (metrics[name][0], getattr(glyf[name], 'xMin', 0))
    classes = font['GDEF'].table.GlyphClassDef
    if classes:
        classes.classDefs.update({name: 1 for name in names})
    return ligatures, by_first


def renumber(node, seen):
    """Moves every lookup that a contextual rule names up by one."""
    # Rules share nodes; the set holds only nodes of the font, since the id of a passing list may come back.
    if id(node) in seen:
        return
    seen.add(id(node))
    if isinstance(node, otTables.SubstLookupRecord):
        node.LookupListIndex += 1
        return
    if hasattr(node, 'ensureDecompiled'):
        node.ensureDecompiled()
    if isinstance(node, dict):
        parts = node.values()
    elif isinstance(node, list):
        parts = node
    else:
        parts = vars(node).values() if hasattr(node, '__dict__') else []
    for part in list(parts):
        renumber(part, seen)


def substitute_first(font, ligatures):
    """Makes the ligatures the first substitution of ccmp, before any rule that would take a syllable apart."""
    gsub = font['GSUB'].table
    renumber(gsub.LookupList, set())
    lookup = otTables.Lookup()
    lookup.LookupType, lookup.LookupFlag = 4, 0
    lookup.SubTable, lookup.SubTableCount = [buildLigatureSubstSubtable(ligatures)], 1
    gsub.LookupList.Lookup.insert(0, lookup)
    gsub.LookupList.LookupCount += 1
    for record in gsub.FeatureList.FeatureRecord:
        feature = record.Feature
        feature.LookupListIndex = [index + 1 for index in feature.LookupListIndex]
        if record.FeatureTag == 'ccmp':
            feature.LookupListIndex.insert(0, 0)
        feature.LookupCount = len(feature.LookupListIndex)
    assert any(record.FeatureTag == 'ccmp' for record in gsub.FeatureList.FeatureRecord), 'the font has no ccmp'


def copy_kerning(font, by_first):
    """Kerns each cluster after a leading vowel as its consonant is kerned."""
    for lookup in font['GPOS'].table.LookupList.Lookup:
        for subtable in lookup.SubTable:
            subtable = getattr(subtable, 'ExtSubTable', subtable)
            if subtable.LookupType != 2:
                continue
            if subtable.Format == 2:
                classes = subtable.ClassDef2.classDefs
                classes.update({name: classes[first] for first, names in by_first.items() if first in classes for name in names})
                continue
            for pairs in subtable.PairSet:
                for record in list(pairs.PairValueRecord):
                    for name in by_first.get(record.SecondGlyph, []):
                        copy = otTables.PairValueRecord()
                        copy.SecondGlyph, copy.Value1 = name, record.Value1
                        if hasattr(record, 'Value2'):
                            copy.Value2 = record.Value2
                        pairs.PairValueRecord.append(copy)
                pairs.PairValueRecord.sort(key=lambda record: font.getGlyphID(record.SecondGlyph))
                pairs.PairValueCount = len(pairs.PairValueRecord)


for style in STYLES:
    source = APP_FONTS / f'BaiJamjuree-{style}.ttf'
    # The file is the same whenever it is made.
    font = TTFont(source, recalcTimestamp=False)
    ligatures, by_first = add_clusters(font, source)
    substitute_first(font, ligatures)
    copy_kerning(font, by_first)
    font.save(HERE / source.name)
    print(f'{source.name}: {len(ligatures)} clusters')
