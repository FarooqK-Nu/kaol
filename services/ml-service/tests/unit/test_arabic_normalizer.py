from app.normalization import normalize_arabic


def test_strips_diacritics_and_maps_alif_forms():
    assert normalize_arabic("ٱلرَّحْمَٰنِ") == "الرحمن"
    assert normalize_arabic("أإآ") == "ااا"


def test_uthmani_and_imlaei_differ_by_design():
    assert normalize_arabic("ٱلصَّلَوٰةَ") == "الصلوه"
    assert normalize_arabic("الصَّلَاةَ") == "الصلاه"


def test_letter_mappings():
    assert normalize_arabic("ى") == "ي"
    assert normalize_arabic("ة") == "ه"
    assert normalize_arabic("ؤ") == "و"
    assert normalize_arabic("ئ") == "ي"
    assert normalize_arabic("سماء") == "سما"


def test_allah_ligature_nfkc():
    assert normalize_arabic("ﷲ") == "الله"


def test_tatweel_and_quranic_marks_removed():
    assert normalize_arabic("الــله") == "الله"
    assert normalize_arabic("مِن۝࣓") == "من"


def test_non_arabic_removed_and_whitespace_collapsed():
    assert normalize_arabic("abc 123 ، بسم\n\t الله!") == "بسم الله"


def test_empty_and_idempotent():
    assert normalize_arabic("") == ""
    text = "ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ"
    once = normalize_arabic(text)
    assert normalize_arabic(once) == once
