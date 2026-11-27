"""Vetted phrasebook for hosts without the MarianMT models (e.g. Render lite).

Everything the lite pipeline says is drawn from fixed sets - the curated self-care
sentences in safety.py, a summary template and the symptom lexicon - so those can be
translated once, by hand, instead of by a translation model. The same tables let the
server understand short symptom descriptions typed or spoken in Hindi, Kannada, Tamil
and Telugu (keyword spotting, not free-text understanding).

Like phrases.py these strings must be reviewed by native speakers before clinical use.
"""
from __future__ import annotations

import re
from typing import Dict, List, Optional, Sequence, Tuple

LANGS = ("hi", "kn", "ta", "te")

# --------------------------------------------------------------------------- #
# Symptoms: English lexicon term -> per language [display form, *other spoken/written forms]
# Order matters for matching: specific phrases before the generic "pain".
# --------------------------------------------------------------------------- #
SYMPTOMS: Dict[str, Dict[str, List[str]]] = {
    "headache": {"hi": ["सिरदर्द", "सिर दर्द", "सिर में दर्द"], "kn": ["ತಲೆನೋವು", "ತಲೆ ನೋವು"], "ta": ["தலைவலி", "தலை வலி"], "te": ["తలనొప్పి", "తల నొప్పి"]},
    "fever": {"hi": ["बुखार", "बुख़ार", "ज्वर"], "kn": ["ಜ್ವರ"], "ta": ["காய்ச்சல்"], "te": ["జ్వరం", "జ్వరము"]},
    "dry cough": {"hi": ["सूखी खांसी", "सूखी खाँसी"], "kn": ["ಒಣ ಕೆಮ್ಮು"], "ta": ["வறட்டு இருமல்"], "te": ["పొడి దగ్గు"]},
    "cough": {"hi": ["खांसी", "खाँसी"], "kn": ["ಕೆಮ್ಮು"], "ta": ["இருமல்"], "te": ["దగ్గు"]},
    "runny nose": {"hi": ["नाक बहना", "बहती नाक", "नाक बह"], "kn": ["ಮೂಗು ಸೋರುವುದು", "ಮೂಗು ಸೋರು"], "ta": ["மூக்கு ஒழுகுதல்", "மூக்கு ஒழுகு"], "te": ["ముక్కు కారడం", "ముక్కు కారు"]},
    "blocked nose": {"hi": ["बंद नाक", "नाक बंद"], "kn": ["ಮೂಗು ಕಟ್ಟು"], "ta": ["மூக்கடைப்பு"], "te": ["ముక్కు దిబ్బడ"]},
    "cold": {"hi": ["जुकाम", "ज़ुकाम", "सर्दी"], "kn": ["ನೆಗಡಿ", "ಶೀತ"], "ta": ["சளி", "ஜலதோஷம்"], "te": ["జలుబు"]},
    "sneezing": {"hi": ["छींक"], "kn": ["ಸೀನು"], "ta": ["தும்மல்"], "te": ["తుమ్ము"]},
    "sore throat": {"hi": ["गले में खराश", "गले में ख़राश", "गला खराब", "गले में दर्द", "गला दर्द"], "kn": ["ಗಂಟಲು ನೋವು", "ಗಂಟಲು ಕೆರೆತ"], "ta": ["தொண்டை வலி", "தொண்டை கரகரப்பு"], "te": ["గొంతు నొప్పి", "గొంతు గరగర"]},
    "stomach pain": {"hi": ["पेट दर्द", "पेट में दर्द"], "kn": ["ಹೊಟ್ಟೆ ನೋವು", "ಹೊಟ್ಟೆನೋವು"], "ta": ["வயிற்று வலி", "வயிற்றுவலி"], "te": ["కడుపు నొప్పి", "కడుపునొప్పి"]},
    "nausea": {"hi": ["जी मिचलाना", "जी मिचला", "मतली", "उबकाई"], "kn": ["ವಾಕರಿಕೆ"], "ta": ["குமட்டல்"], "te": ["వికారం"]},
    "vomiting": {"hi": ["उल्टी", "उलटी"], "kn": ["ವಾಂತಿ"], "ta": ["வாந்தி"], "te": ["వాంతులు", "వాంతి"]},
    "diarrhea": {"hi": ["दस्त", "डायरिया"], "kn": ["ಭೇದಿ", "ಅತಿಸಾರ"], "ta": ["வயிற்றுப்போக்கு"], "te": ["విరేచనాలు"]},
    "constipation": {"hi": ["कब्ज"], "kn": ["ಮಲಬದ್ಧತೆ"], "ta": ["மலச்சிக்கல்"], "te": ["మలబద్ధకం"]},
    "acidity": {"hi": ["एसिडिटी", "पेट में जलन"], "kn": ["ಆಸಿಡಿಟಿ", "ಎದೆಯುರಿ"], "ta": ["அசிடிட்டி", "நெஞ்செரிச்சல்"], "te": ["అసిడిటీ", "గుండెల్లో మంట"]},
    "back pain": {"hi": ["कमर दर्द", "पीठ दर्द", "कमर में दर्द"], "kn": ["ಬೆನ್ನು ನೋವು", "ಸೊಂಟ ನೋವು"], "ta": ["முதுகு வலி", "முதுகுவலி"], "te": ["వెన్నునొప్పి", "వెన్ను నొప్పి", "నడుము నొప్పి"]},
    "body ache": {"hi": ["बदन दर्द", "शरीर में दर्द", "शरीर दर्द"], "kn": ["ಮೈಕೈ ನೋವು", "ಮೈ ನೋವು"], "ta": ["உடல் வலி", "உடம்பு வலி"], "te": ["ఒళ్ళు నొప్పులు", "శరీర నొప్పులు"]},
    "joint pain": {"hi": ["जोड़ों में दर्द", "जोड़ों का दर्द"], "kn": ["ಕೀಲು ನೋವು"], "ta": ["மூட்டு வலி"], "te": ["కీళ్ల నొప్పి", "కీళ్ళ నొప్పులు"]},
    "neck pain": {"hi": ["गर्दन दर्द", "गर्दन में दर्द"], "kn": ["ಕುತ್ತಿಗೆ ನೋವು"], "ta": ["கழுத்து வலி"], "te": ["మెడ నొప్పి"]},
    "knee pain": {"hi": ["घुटने में दर्द", "घुटनों में दर्द", "घुटने का दर्द"], "kn": ["ಮಂಡಿ ನೋವು", "ಮೊಣಕಾಲು ನೋವು"], "ta": ["முழங்கால் வலி"], "te": ["మోకాలి నొప్పి", "మోకాళ్ల నొప్పులు"]},
    "toothache": {"hi": ["दांत दर्द", "दाँत दर्द", "दांत में दर्द"], "kn": ["ಹಲ್ಲು ನೋವು"], "ta": ["பல் வலி"], "te": ["పంటి నొప్పి", "పన్ను నొప్పి"]},
    "earache": {"hi": ["कान दर्द", "कान में दर्द"], "kn": ["ಕಿವಿ ನೋವು"], "ta": ["காது வலி"], "te": ["చెవి నొప్పి"]},
    "eye pain": {"hi": ["आंख में दर्द", "आँख में दर्द", "आंख दर्द"], "kn": ["ಕಣ್ಣು ನೋವು"], "ta": ["கண் வலி"], "te": ["కంటి నొప్పి"]},
    "red eyes": {"hi": ["आंखें लाल", "लाल आंखें", "आँखें लाल"], "kn": ["ಕಣ್ಣು ಕೆಂಪು"], "ta": ["கண் சிவப்பு"], "te": ["కళ్ళు ఎర్ర"]},
    "dizziness": {"hi": ["चक्कर"], "kn": ["ತಲೆತಿರುಗು", "ತಲೆ ತಿರುಗು", "ತಲೆ ಸುತ್ತು"], "ta": ["தலைச்சுற்றல்", "தலைசுற்றல்"], "te": ["తల తిరగడం", "తల తిరుగు", "కళ్ళు తిరగడం"]},
    "fatigue": {"hi": ["थकान", "थकावट"], "kn": ["ಆಯಾಸ", "ಸುಸ್ತು"], "ta": ["சோர்வு", "களைப்பு"], "te": ["అలసట", "నీరసం"]},
    "weakness": {"hi": ["कमजोरी", "कमज़ोरी"], "kn": ["ನಿಶ್ಶಕ್ತಿ", "ದೌರ್ಬಲ್ಯ"], "ta": ["பலவீனம்"], "te": ["బలహీనత"]},
    "chills": {"hi": ["कंपकंपी", "ठंड लगना", "ठंड लग"], "kn": ["ನಡುಕ", "ಚಳಿ"], "ta": ["குளிர் நடுக்கம்"], "te": ["చలి"]},
    "rash": {"hi": ["दाने", "चकत्ते", "रैश"], "kn": ["ದದ್ದು"], "ta": ["தடிப்பு"], "te": ["దద్దుర్లు"]},
    "itching": {"hi": ["खुजली"], "kn": ["ತುರಿಕೆ"], "ta": ["அரிப்பு"], "te": ["దురద"]},
    "swelling": {"hi": ["सूजन"], "kn": ["ಊತ"], "ta": ["வீக்கம்"], "te": ["వాపు"]},
    "loss of appetite": {"hi": ["भूख नहीं", "भूख न लगना", "भूख कम"], "kn": ["ಹಸಿವಿಲ್ಲ", "ಹಸಿವು ಇಲ್ಲ"], "ta": ["பசியின்மை", "பசி இல்லை"], "te": ["ఆకలి లేదు", "ఆకలి లేకపోవడం"]},
    "burning urination": {"hi": ["पेशाब में जलन"], "kn": ["ಮೂತ್ರದಲ್ಲಿ ಉರಿ", "ಮೂತ್ರ ವಿಸರ್ಜನೆಯಲ್ಲಿ ಉರಿ"], "ta": ["சிறுநீர் எரிச்சல்"], "te": ["మూత్రంలో మంట"]},
    "insomnia": {"hi": ["अनिद्रा", "नींद नहीं"], "kn": ["ನಿದ್ರಾಹೀನತೆ", "ನಿದ್ರೆ ಬರುವುದಿಲ್ಲ"], "ta": ["தூக்கமின்மை"], "te": ["నిద్రలేమి"]},
    "pain": {"hi": ["दर्द"], "kn": ["ನೋವು"], "ta": ["வலி"], "te": ["నొప్పి"]},
}
# English lexicon synonyms shown with the same native name
_SYMPTOM_ALIASES = {
    "stomach ache": "stomach pain", "abdominal pain": "stomach pain", "belly pain": "stomach pain",
    "diarrhoea": "diarrhea", "loose motions": "diarrhea", "stuffy nose": "blocked nose", "congestion": "blocked nose",
    "throat pain": "sore throat", "body pain": "body ache", "muscle pain": "body ache", "tiredness": "fatigue",
    "high temperature": "fever", "skin rash": "rash", "hives": "rash", "migraine": "headache",
    "breathlessness": "shortness of breath", "indigestion": "acidity",
}

# --------------------------------------------------------------------------- #
# Duration and severity
# --------------------------------------------------------------------------- #
_UNITS_IN: Dict[str, List[Tuple[str, str]]] = {  # (native stem, english unit)
    "hi": [("घंट", "hour"), ("दिन", "day"), ("हफ्त", "week"), ("हफ़्त", "week"), ("सप्ताह", "week"), ("महीन", "month"), ("साल", "year"), ("वर्ष", "year")],
    "kn": [("ಗಂಟೆ", "hour"), ("ದಿನ", "day"), ("ವಾರ", "week"), ("ತಿಂಗಳ", "month"), ("ವರ್ಷ", "year")],
    "ta": [("மணி", "hour"), ("நாள", "day"), ("நாட்", "day"), ("வார", "week"), ("மாத", "month"), ("வருட", "year"), ("ஆண்டு", "year")],
    "te": [("గంట", "hour"), ("రోజ", "day"), ("వార", "week"), ("నెల", "month"), ("సంవత్సర", "year"), ("ఏడాది", "year")],
}
_NUM_WORDS: Dict[str, Dict[str, int]] = {
    "hi": {"एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "छह": 6, "छः": 6, "सात": 7, "दस": 10},
    "kn": {"ಒಂದು": 1, "ಎರಡು": 2, "ಮೂರು": 3, "ನಾಲ್ಕು": 4, "ಐದು": 5, "ಆರು": 6, "ಏಳು": 7, "ಹತ್ತು": 10},
    "ta": {"ஒரு": 1, "ஒன்று": 1, "இரண்டு": 2, "ரெண்டு": 2, "மூன்று": 3, "நான்கு": 4, "ஐந்து": 5, "ஆறு": 6, "ஏழு": 7, "பத்து": 10},
    "te": {"ఒక": 1, "ఒకటి": 1, "రెండు": 2, "మూడు": 3, "నాలుగు": 4, "ఐదు": 5, "ఆరు": 6, "ఏడు": 7, "పది": 10},
}
# Relative times. Order: most specific first ("last night" before "yesterday").
_TIME_WORDS: Dict[str, List[Tuple[str, str]]] = {
    "hi": [("कल रात", "since last night"), ("कल से", "since yesterday"), ("सुबह से", "since this morning"), ("आज से", "since this morning")],
    "kn": [("ನಿನ್ನೆ ರಾತ್ರಿ", "since last night"), ("ನಿನ್ನೆ", "since yesterday"), ("ಬೆಳಿಗ್ಗೆ", "since this morning"), ("ಬೆಳಗ್ಗೆ", "since this morning"), ("ಇಂದಿನಿಂದ", "since this morning")],
    "ta": [("நேற்று இரவு", "since last night"), ("நேற்று", "since yesterday"), ("காலை", "since this morning"), ("இன்றிலிருந்து", "since this morning")],
    "te": [("నిన్న రాత్రి", "since last night"), ("నిన్న", "since yesterday"), ("ఉదయం", "since this morning"), ("పొద్దున", "since this morning"), ("ఈ రోజు నుండి", "since this morning")],
}
_SEVERITY_IN: Dict[str, List[Tuple[str, str]]] = {  # severe words first
    "hi": [("असहनीय", "severe"), ("बहुत ज़्यादा", "severe"), ("बहुत ज्यादा", "severe"), ("बहुत तेज", "severe"), ("गंभीर", "severe"), ("मध्यम", "moderate"), ("हल्का", "mild"), ("हल्की", "mild"), ("थोड़ा", "mild"), ("थोड़ी", "mild")],
    "kn": [("ಅಸಹನೀಯ", "severe"), ("ತುಂಬಾ", "severe"), ("ತೀವ್ರ", "severe"), ("ಜಾಸ್ತಿ", "severe"), ("ಮಧ್ಯಮ", "moderate"), ("ಸ್ವಲ್ಪ", "mild"), ("ಸೌಮ್ಯ", "mild")],
    "ta": [("தாங்க முடியாத", "severe"), ("கடுமையான", "severe"), ("மிகவும்", "severe"), ("ரொம்ப", "severe"), ("மிதமான", "moderate"), ("லேசான", "mild"), ("லேசாக", "mild"), ("கொஞ்சம்", "mild")],
    "te": [("భరించలేని", "severe"), ("తీవ్రమైన", "severe"), ("చాలా", "severe"), ("మోస్తరు", "moderate"), ("మధ్యస్థ", "moderate"), ("కొంచెం", "mild"), ("తేలికపాటి", "mild"), ("స్వల్ప", "mild")],
}

_UNIT_OUT = {
    "hi": {"hour": "घंटे", "day": "दिन", "week": "सप्ताह", "month": "महीने", "year": "साल"},
    "kn": {"hour": "ಗಂಟೆ", "day": "ದಿನ", "week": "ವಾರ", "month": "ತಿಂಗಳು", "year": "ವರ್ಷ"},
    "ta": {"hour": "மணி நேரம்", "day": "நாட்கள்", "week": "வாரம்", "month": "மாதம்", "year": "ஆண்டு"},
    "te": {"hour": "గంటలు", "day": "రోజులు", "week": "వారాలు", "month": "నెలలు", "year": "సంవత్సరాలు"},
}
_TIME_OUT = {
    "since yesterday": {"hi": "कल से", "kn": "ನಿನ್ನೆಯಿಂದ", "ta": "நேற்றிலிருந்து", "te": "నిన్నటి నుండి"},
    "since this morning": {"hi": "आज सुबह से", "kn": "ಇಂದು ಬೆಳಿಗ್ಗೆಯಿಂದ", "ta": "இன்று காலையிலிருந்து", "te": "ఈ రోజు ఉదయం నుండి"},
    "since last night": {"hi": "कल रात से", "kn": "ನಿನ್ನೆ ರಾತ್ರಿಯಿಂದ", "ta": "நேற்று இரவிலிருந்து", "te": "నిన్న రాత్రి నుండి"},
}
_SEVERITY_OUT = {
    "mild": {"hi": "हल्का", "kn": "ಸೌಮ್ಯ", "ta": "லேசானது", "te": "తేలికపాటి"},
    "moderate": {"hi": "मध्यम", "kn": "ಮಧ್ಯಮ", "ta": "மிதமானது", "te": "మధ్యస్థం"},
    "severe": {"hi": "गंभीर", "kn": "ತೀವ್ರ", "ta": "கடுமையானது", "te": "తీవ్రమైనది"},
}
_SEVERITY_SYNONYMS = {"slight": "mild", "minor": "mild", "medium": "moderate", "very bad": "severe", "unbearable": "severe",
                      "excruciating": "severe", "terrible": "severe", "intense": "severe", "extreme": "severe", "worst": "severe"}

_SUMMARY = {
    "hi": ("आपके बताए लक्षण: {sym}।", "अवधि: {dur}।", "गंभीरता: {sev}।", "ज्ञात एलर्जी: {x}।"),
    "kn": ("ನೀವು ತಿಳಿಸಿದ ಲಕ್ಷಣಗಳು: {sym}.", "ಅವಧಿ: {dur}.", "ತೀವ್ರತೆ: {sev}.", "ತಿಳಿದಿರುವ ಅಲರ್ಜಿಗಳು: {x}."),
    "ta": ("நீங்கள் கூறிய அறிகுறிகள்: {sym}.", "காலம்: {dur}.", "தீவிரம்: {sev}.", "அறியப்பட்ட ஒவ்வாமைகள்: {x}."),
    "te": ("మీరు చెప్పిన లక్షణాలు: {sym}.", "వ్యవధి: {dur}.", "తీవ్రత: {sev}.", "తెలిసిన అలెర్జీలు: {x}."),
}

# --------------------------------------------------------------------------- #
# Curated self-care sentences (safety.CURATED), translated by hand
# --------------------------------------------------------------------------- #
REMEDIES: Dict[str, Dict[str, str]] = {
    "Rest and drink plenty of fluids such as water, oral rehydration solution, or clear soup.": {
        "hi": "आराम करें और खूब तरल पदार्थ पिएँ, जैसे पानी, ओआरएस (ORS) घोल या साफ़ सूप।",
        "kn": "ವಿಶ್ರಾಂತಿ ಪಡೆಯಿರಿ ಮತ್ತು ನೀರು, ಒಆರ್‌ಎಸ್ (ORS) ದ್ರಾವಣ ಅಥವಾ ತಿಳಿ ಸೂಪ್‌ನಂತಹ ದ್ರವಗಳನ್ನು ಸಾಕಷ್ಟು ಕುಡಿಯಿರಿ.",
        "ta": "ஓய்வெடுங்கள்; தண்ணீர், ORS கரைசல் அல்லது தெளிவான சூப் போன்ற திரவங்களை நிறைய அருந்துங்கள்.",
        "te": "విశ్రాంతి తీసుకోండి; నీరు, ORS ద్రావణం లేదా పలుచని సూప్ వంటి ద్రవాలు ఎక్కువగా తాగండి.",
    },
    "Paracetamol (acetaminophen) may help lower fever or ease aches; follow the dose printed on the package label and do not exceed it.": {
        "hi": "पैरासिटामोल (एसिटामिनोफ़ेन) बुखार कम करने या दर्द में आराम दे सकती है; पैकेट पर छपी खुराक ही लें और उससे ज़्यादा न लें।",
        "kn": "ಪ್ಯಾರಾಸಿಟಮಾಲ್ (ಅಸಿಟಮಿನೋಫೆನ್) ಜ್ವರ ಕಡಿಮೆ ಮಾಡಲು ಅಥವಾ ನೋವು ಶಮನಕ್ಕೆ ಸಹಾಯ ಮಾಡಬಹುದು; ಪ್ಯಾಕೆಟ್ ಮೇಲೆ ಮುದ್ರಿಸಿದ ಪ್ರಮಾಣವನ್ನೇ ಅನುಸರಿಸಿ, ಅದನ್ನು ಮೀರಬೇಡಿ.",
        "ta": "பாராசிட்டமால் (அசெட்டமினோஃபென்) காய்ச்சலைக் குறைக்க அல்லது வலியைத் தணிக்க உதவலாம்; பொதியில் அச்சிடப்பட்ட அளவையே பின்பற்றுங்கள், அதை மீற வேண்டாம்.",
        "te": "పారాసిటమాల్ (అసిటమినోఫెన్) జ్వరం తగ్గించడానికి లేదా నొప్పులు తగ్గడానికి సహాయపడవచ్చు; ప్యాకెట్‌పై ముద్రించిన మోతాదునే పాటించండి, దాన్ని మించకండి.",
    },
    "Wear light clothing and keep the room comfortably cool.": {
        "hi": "हल्के कपड़े पहनें और कमरे को आरामदायक ठंडा रखें।",
        "kn": "ಹಗುರವಾದ ಬಟ್ಟೆ ಧರಿಸಿ ಮತ್ತು ಕೋಣೆಯನ್ನು ಹಿತಕರವಾಗಿ ತಂಪಾಗಿಡಿ.",
        "ta": "லேசான ஆடைகளை அணிந்து, அறையை இதமாகக் குளிர்ச்சியாக வைத்திருங்கள்.",
        "te": "తేలికపాటి దుస్తులు ధరించండి, గదిని సౌకర్యవంతంగా చల్లగా ఉంచండి.",
    },
    "Rest in a quiet, dim room and drink water; dehydration and skipped meals can trigger headaches.": {
        "hi": "शांत, कम रोशनी वाले कमरे में आराम करें और पानी पिएँ; पानी की कमी और भोजन छोड़ने से सिरदर्द हो सकता है।",
        "kn": "ಶಾಂತವಾದ, ಮಂದ ಬೆಳಕಿನ ಕೋಣೆಯಲ್ಲಿ ವಿಶ್ರಾಂತಿ ಪಡೆದು ನೀರು ಕುಡಿಯಿರಿ; ನಿರ್ಜಲೀಕರಣ ಮತ್ತು ಊಟ ತಪ್ಪಿಸುವುದರಿಂದ ತಲೆನೋವು ಬರಬಹುದು.",
        "ta": "அமைதியான, மங்கலான வெளிச்சமுள்ள அறையில் ஓய்வெடுத்து தண்ணீர் அருந்துங்கள்; நீர்ச்சத்துக் குறைவும் உணவைத் தவிர்ப்பதும் தலைவலியைத் தூண்டலாம்.",
        "te": "నిశ్శబ్దంగా, తక్కువ వెలుతురు ఉన్న గదిలో విశ్రాంతి తీసుకుని నీరు తాగండి; శరీరంలో నీటి లోపం, భోజనం మానేయడం తలనొప్పికి కారణం కావచ్చు.",
    },
    "Paracetamol (acetaminophen) may ease a headache; follow the package label for the dose.": {
        "hi": "पैरासिटामोल (एसिटामिनोफ़ेन) सिरदर्द में आराम दे सकती है; खुराक के लिए पैकेट पर दिए निर्देश मानें।",
        "kn": "ಪ್ಯಾರಾಸಿಟಮಾಲ್ (ಅಸಿಟಮಿನೋಫೆನ್) ತಲೆನೋವನ್ನು ಶಮನ ಮಾಡಬಹುದು; ಪ್ರಮಾಣಕ್ಕಾಗಿ ಪ್ಯಾಕೆಟ್ ಮೇಲಿನ ಸೂಚನೆಯನ್ನು ಅನುಸರಿಸಿ.",
        "ta": "பாராசிட்டமால் (அசெட்டமினோஃபென்) தலைவலியைத் தணிக்கலாம்; அளவுக்கு பொதியிலுள்ள குறிப்பைப் பின்பற்றுங்கள்.",
        "te": "పారాసిటమాల్ (అసిటమినోఫెన్) తలనొప్పిని తగ్గించవచ్చు; మోతాదు కోసం ప్యాకెట్‌పై సూచనలను పాటించండి.",
    },
    "A cool or warm compress on the forehead or neck can help.": {
        "hi": "माथे या गर्दन पर ठंडी या गर्म सिकाई मदद कर सकती है।",
        "kn": "ಹಣೆ ಅಥವಾ ಕುತ್ತಿಗೆಗೆ ತಣ್ಣನೆಯ ಅಥವಾ ಬೆಚ್ಚನೆಯ ಒದ್ದೆ ಬಟ್ಟೆ ಇಡುವುದು ಸಹಾಯ ಮಾಡಬಹುದು.",
        "ta": "நெற்றி அல்லது கழுத்தில் குளிர்ந்த அல்லது வெதுவெதுப்பான ஒத்தடம் கொடுப்பது உதவலாம்.",
        "te": "నుదురు లేదా మెడపై చల్లని లేదా గోరువెచ్చని కాపడం పెట్టడం సహాయపడవచ్చు.",
    },
    "Sip warm fluids through the day and use a humidifier or steam inhalation to soothe the airways.": {
        "hi": "दिन भर गुनगुने तरल पदार्थ घूँट-घूँट पिएँ और साँस की नली को आराम देने के लिए ह्यूमिडिफ़ायर या भाप लें।",
        "kn": "ದಿನವಿಡೀ ಬೆಚ್ಚಗಿನ ದ್ರವಗಳನ್ನು ಸ್ವಲ್ಪ ಸ್ವಲ್ಪವಾಗಿ ಕುಡಿಯಿರಿ ಮತ್ತು ಉಸಿರಾಟ ನಾಳವನ್ನು ಶಮನಗೊಳಿಸಲು ಹ್ಯೂಮಿಡಿಫೈಯರ್ ಬಳಸಿ ಅಥವಾ ಹಬೆ ತೆಗೆದುಕೊಳ್ಳಿ.",
        "ta": "நாள் முழுவதும் வெதுவெதுப்பான திரவங்களைச் சிறிது சிறிதாக அருந்துங்கள்; சுவாசப் பாதையை இதமாக்க ஈரப்பதமூட்டி பயன்படுத்துங்கள் அல்லது ஆவி பிடியுங்கள்.",
        "te": "రోజంతా గోరువెచ్చని ద్రవాలు కొద్దికొద్దిగా తాగండి; శ్వాసనాళాలకు ఉపశమనం కోసం హ్యూమిడిఫైయర్ వాడండి లేదా ఆవిరి పట్టండి.",
    },
    "A teaspoon of honey in warm water may soothe a cough in adults and children over one year old.": {
        "hi": "गुनगुने पानी में एक चम्मच शहद वयस्कों और एक साल से बड़े बच्चों की खाँसी में आराम दे सकता है।",
        "kn": "ಬೆಚ್ಚಗಿನ ನೀರಿನಲ್ಲಿ ಒಂದು ಚಮಚ ಜೇನುತುಪ್ಪ ವಯಸ್ಕರು ಮತ್ತು ಒಂದು ವರ್ಷಕ್ಕಿಂತ ಮೇಲ್ಪಟ್ಟ ಮಕ್ಕಳ ಕೆಮ್ಮನ್ನು ಶಮನ ಮಾಡಬಹುದು.",
        "ta": "வெதுவெதுப்பான நீரில் ஒரு தேக்கரண்டி தேன், பெரியவர்கள் மற்றும் ஒரு வயதுக்கு மேற்பட்ட குழந்தைகளின் இருமலைத் தணிக்கலாம்.",
        "te": "గోరువెచ్చని నీటిలో ఒక చెంచా తేనె పెద్దలు, ఏడాది పైబడిన పిల్లల దగ్గును తగ్గించవచ్చు.",
    },
    "Avoid smoke, dust and cold drinks while the cough lasts.": {
        "hi": "खाँसी रहने तक धुएँ, धूल और ठंडे पेय से बचें।",
        "kn": "ಕೆಮ್ಮು ಇರುವವರೆಗೆ ಹೊಗೆ, ಧೂಳು ಮತ್ತು ತಂಪು ಪಾನೀಯಗಳಿಂದ ದೂರವಿರಿ.",
        "ta": "இருமல் இருக்கும் வரை புகை, தூசு, குளிர் பானங்களைத் தவிர்க்கவும்.",
        "te": "దగ్గు ఉన్నంతవరకు పొగ, దుమ్ము, చల్లని పానీయాలకు దూరంగా ఉండండి.",
    },
    "Rest, drink warm fluids, and use steam inhalation to ease congestion.": {
        "hi": "आराम करें, गुनगुने तरल पिएँ और बंद नाक में आराम के लिए भाप लें।",
        "kn": "ವಿಶ್ರಾಂತಿ ಪಡೆಯಿರಿ, ಬೆಚ್ಚಗಿನ ದ್ರವಗಳನ್ನು ಕುಡಿಯಿರಿ ಮತ್ತು ಕಟ್ಟಿದ ಮೂಗು ಸಡಿಲಿಸಲು ಹಬೆ ತೆಗೆದುಕೊಳ್ಳಿ.",
        "ta": "ஓய்வெடுங்கள், வெதுவெதுப்பான திரவங்களை அருந்துங்கள், மூக்கடைப்பைக் குறைக்க ஆவி பிடியுங்கள்.",
        "te": "విశ్రాంతి తీసుకోండి, గోరువెచ్చని ద్రవాలు తాగండి, ముక్కు దిబ్బడ తగ్గడానికి ఆవిరి పట్టండి.",
    },
    "Saline nasal drops or a saline gargle can relieve a blocked nose or irritated throat.": {
        "hi": "नमक के पानी (सलाइन) की नाक की बूँदें या नमक के पानी से गरारे बंद नाक या गले की खराश में राहत दे सकते हैं।",
        "kn": "ಸಲೈನ್ ಮೂಗಿನ ಹನಿಗಳು ಅಥವಾ ಉಪ್ಪುನೀರಿನ ಗಾರ್ಗಲ್ ಕಟ್ಟಿದ ಮೂಗು ಅಥವಾ ಗಂಟಲು ಕೆರೆತಕ್ಕೆ ಉಪಶಮನ ನೀಡಬಹುದು.",
        "ta": "உப்புநீர் (சலைன்) மூக்கு சொட்டுகள் அல்லது உப்புநீர் கொப்பளிப்பு மூக்கடைப்பு அல்லது தொண்டை எரிச்சலைத் தணிக்கலாம்.",
        "te": "సెలైన్ ముక్కు చుక్కలు లేదా ఉప్పునీటి పుక్కిలింత ముక్కు దిబ్బడ లేదా గొంతు గరగరకు ఉపశమనం ఇవ్వవచ్చు.",
    },
    "Wash hands often and avoid close contact to prevent spreading it.": {
        "hi": "दूसरों में फैलने से रोकने के लिए बार-बार हाथ धोएँ और नज़दीकी संपर्क से बचें।",
        "kn": "ಇತರರಿಗೆ ಹರಡದಂತೆ ಆಗಾಗ ಕೈ ತೊಳೆಯಿರಿ ಮತ್ತು ನಿಕಟ ಸಂಪರ್ಕ ತಪ್ಪಿಸಿ.",
        "ta": "பிறருக்குப் பரவாமல் இருக்க அடிக்கடி கைகளைக் கழுவுங்கள், நெருங்கிய தொடர்பைத் தவிர்க்கவும்.",
        "te": "ఇతరులకు వ్యాపించకుండా తరచూ చేతులు కడుక్కోండి, దగ్గరి సంబంధాన్ని నివారించండి.",
    },
    "Gargle with warm salt water a few times a day and sip warm fluids.": {
        "hi": "दिन में कुछ बार गुनगुने नमक वाले पानी से गरारे करें और गुनगुने तरल घूँट-घूँट पिएँ।",
        "kn": "ದಿನಕ್ಕೆ ಕೆಲವು ಬಾರಿ ಬೆಚ್ಚಗಿನ ಉಪ್ಪುನೀರಿನಿಂದ ಗಾರ್ಗಲ್ ಮಾಡಿ ಮತ್ತು ಬೆಚ್ಚಗಿನ ದ್ರವಗಳನ್ನು ಸ್ವಲ್ಪ ಸ್ವಲ್ಪವಾಗಿ ಕುಡಿಯಿರಿ.",
        "ta": "நாளுக்குச் சில முறை வெதுவெதுப்பான உப்புநீரில் வாய் கொப்பளித்து, வெதுவெதுப்பான திரவங்களைச் சிறிது சிறிதாக அருந்துங்கள்.",
        "te": "రోజుకు కొన్నిసార్లు గోరువెచ్చని ఉప్పునీటితో పుక్కిలించండి, గోరువెచ్చని ద్రవాలు కొద్దికొద్దిగా తాగండి.",
    },
    "Throat lozenges may soothe soreness in adults; follow the package label.": {
        "hi": "गले की गोलियाँ (लॉज़ेंज) वयस्कों में खराश को आराम दे सकती हैं; पैकेट पर दिए निर्देश मानें।",
        "kn": "ಗಂಟಲು ಲಾಜೆಂಜ್‌ಗಳು ವಯಸ್ಕರಲ್ಲಿ ಗಂಟಲು ನೋವನ್ನು ಶಮನ ಮಾಡಬಹುದು; ಪ್ಯಾಕೆಟ್ ಮೇಲಿನ ಸೂಚನೆ ಅನುಸರಿಸಿ.",
        "ta": "தொண்டை மாத்திரைகள் (லோசன்ஜ்) பெரியவர்களுக்குத் தொண்டை வலியைத் தணிக்கலாம்; பொதியிலுள்ள குறிப்பைப் பின்பற்றுங்கள்.",
        "te": "గొంతు లాజెంజెస్ పెద్దల్లో గొంతు నొప్పిని తగ్గించవచ్చు; ప్యాకెట్‌పై సూచనలను పాటించండి.",
    },
    "Rest your voice and avoid smoke and very cold drinks.": {
        "hi": "आवाज़ को आराम दें और धुएँ व बहुत ठंडे पेय से बचें।",
        "kn": "ಧ್ವನಿಗೆ ವಿಶ್ರಾಂತಿ ನೀಡಿ ಮತ್ತು ಹೊಗೆ ಹಾಗೂ ತುಂಬಾ ತಂಪಾದ ಪಾನೀಯಗಳಿಂದ ದೂರವಿರಿ.",
        "ta": "குரலுக்கு ஓய்வு கொடுங்கள்; புகை, மிகக் குளிர்ந்த பானங்களைத் தவிர்க்கவும்.",
        "te": "గొంతుకు విశ్రాంతి ఇవ్వండి; పొగ, బాగా చల్లని పానీయాలకు దూరంగా ఉండండి.",
    },
    "Take small, frequent sips of water or oral rehydration solution and eat bland foods such as rice or toast.": {
        "hi": "पानी या ओआरएस घोल के छोटे-छोटे घूँट बार-बार लें और चावल या टोस्ट जैसा सादा भोजन खाएँ।",
        "kn": "ನೀರು ಅಥವಾ ಒಆರ್‌ಎಸ್ ದ್ರಾವಣವನ್ನು ಆಗಾಗ ಸ್ವಲ್ಪ ಸ್ವಲ್ಪವಾಗಿ ಕುಡಿಯಿರಿ ಮತ್ತು ಅನ್ನ ಅಥವಾ ಟೋಸ್ಟ್‌ನಂತಹ ಸಪ್ಪೆ ಆಹಾರ ಸೇವಿಸಿ.",
        "ta": "தண்ணீர் அல்லது ORS கரைசலை அடிக்கடி சிறிது சிறிதாக அருந்துங்கள்; சாதம் அல்லது டோஸ்ட் போன்ற காரமில்லாத உணவை உண்ணுங்கள்.",
        "te": "నీరు లేదా ORS ద్రావణం తరచూ కొద్దికొద్దిగా తాగండి; అన్నం లేదా టోస్ట్ వంటి సాదా ఆహారం తినండి.",
    },
    "Ginger tea may settle the stomach.": {
        "hi": "अदरक की चाय पेट को आराम दे सकती है।",
        "kn": "ಶುಂಠಿ ಚಹಾ ಹೊಟ್ಟೆಯನ್ನು ಶಾಂತಗೊಳಿಸಬಹುದು.",
        "ta": "இஞ்சி டீ வயிற்றை அமைதிப்படுத்தலாம்.",
        "te": "అల్లం టీ కడుపుకు ఉపశమనం ఇవ్వవచ్చు.",
    },
    "Avoid oily, spicy and very sweet foods until you feel better.": {
        "hi": "ठीक महसूस होने तक तैलीय, मसालेदार और बहुत मीठे भोजन से बचें।",
        "kn": "ಹುಷಾರಾಗುವವರೆಗೆ ಎಣ್ಣೆಯುಕ್ತ, ಖಾರದ ಮತ್ತು ತುಂಬಾ ಸಿಹಿಯಾದ ಆಹಾರ ತಪ್ಪಿಸಿ.",
        "ta": "உடல்நிலை சரியாகும் வரை எண்ணெய், காரம், அதிக இனிப்பு உள்ள உணவுகளைத் தவிர்க்கவும்.",
        "te": "కోలుకునే వరకు నూనె, కారం, బాగా తీపి ఉన్న ఆహారాలకు దూరంగా ఉండండి.",
    },
    "Drink oral rehydration solution and plenty of fluids to replace what is lost.": {
        "hi": "शरीर से निकले पानी की भरपाई के लिए ओआरएस घोल और खूब तरल पदार्थ पिएँ।",
        "kn": "ಕಳೆದುಕೊಂಡ ದ್ರವವನ್ನು ಮರುಪೂರಣ ಮಾಡಲು ಒಆರ್‌ಎಸ್ ದ್ರಾವಣ ಮತ್ತು ಸಾಕಷ್ಟು ದ್ರವಗಳನ್ನು ಕುಡಿಯಿರಿ.",
        "ta": "இழந்த நீரை ஈடுசெய்ய ORS கரைசலையும் நிறைய திரவங்களையும் அருந்துங்கள்.",
        "te": "కోల్పోయిన నీటిని భర్తీ చేయడానికి ORS ద్రావణం, ఎక్కువ ద్రవాలు తాగండి.",
    },
    "Eat bland foods such as rice, banana and curd as tolerated; avoid oily and spicy food.": {
        "hi": "जितना पच सके, चावल, केला और दही जैसा सादा भोजन खाएँ; तैलीय और मसालेदार भोजन से बचें।",
        "kn": "ಸಹಿಸಿಕೊಳ್ಳುವಷ್ಟು ಅನ್ನ, ಬಾಳೆಹಣ್ಣು ಮತ್ತು ಮೊಸರಿನಂತಹ ಸಪ್ಪೆ ಆಹಾರ ಸೇವಿಸಿ; ಎಣ್ಣೆಯುಕ್ತ ಮತ್ತು ಖಾರದ ಆಹಾರ ತಪ್ಪಿಸಿ.",
        "ta": "முடிந்த அளவு சாதம், வாழைப்பழம், தயிர் போன்ற காரமில்லாத உணவை உண்ணுங்கள்; எண்ணெய், காரமான உணவைத் தவிர்க்கவும்.",
        "te": "తట్టుకోగలిగినంత మేర అన్నం, అరటిపండు, పెరుగు వంటి సాదా ఆహారం తినండి; నూనె, కారం ఉన్న ఆహారానికి దూరంగా ఉండండి.",
    },
    "Wash hands thoroughly and drink only safe, boiled or filtered water.": {
        "hi": "हाथ अच्छी तरह धोएँ और केवल सुरक्षित, उबला या फ़िल्टर किया हुआ पानी पिएँ।",
        "kn": "ಕೈಗಳನ್ನು ಚೆನ್ನಾಗಿ ತೊಳೆಯಿರಿ ಮತ್ತು ಸುರಕ್ಷಿತ, ಕುದಿಸಿದ ಅಥವಾ ಶೋಧಿಸಿದ ನೀರನ್ನು ಮಾತ್ರ ಕುಡಿಯಿರಿ.",
        "ta": "கைகளை நன்றாகக் கழுவுங்கள்; பாதுகாப்பான, காய்ச்சிய அல்லது வடிகட்டிய நீரை மட்டுமே அருந்துங்கள்.",
        "te": "చేతులు బాగా కడుక్కోండి; సురక్షితమైన, కాచిన లేదా ఫిల్టర్ చేసిన నీటినే తాగండి.",
    },
    "Eat small, light meals and avoid spicy, oily and acidic foods and drinks.": {
        "hi": "थोड़ा-थोड़ा, हल्का भोजन करें और मसालेदार, तैलीय व खट्टे खाने-पीने से बचें।",
        "kn": "ಸ್ವಲ್ಪ ಸ್ವಲ್ಪವಾಗಿ ಹಗುರ ಊಟ ಮಾಡಿ ಮತ್ತು ಖಾರದ, ಎಣ್ಣೆಯುಕ್ತ ಹಾಗೂ ಹುಳಿ ಆಹಾರ-ಪಾನೀಯ ತಪ್ಪಿಸಿ.",
        "ta": "சிறிய அளவில், லேசான உணவு உண்ணுங்கள்; காரமான, எண்ணெய், புளிப்பான உணவு மற்றும் பானங்களைத் தவிர்க்கவும்.",
        "te": "కొద్దికొద్దిగా తేలికపాటి భోజనం చేయండి; కారం, నూనె, పులుపు ఉన్న ఆహారం, పానీయాలకు దూరంగా ఉండండి.",
    },
    "A warm compress on the abdomen may ease cramping.": {
        "hi": "पेट पर गर्म सिकाई ऐंठन में आराम दे सकती है।",
        "kn": "ಹೊಟ್ಟೆಯ ಮೇಲೆ ಬೆಚ್ಚಗಿನ ಶಾಖ ಕೊಡುವುದು ಸೆಳೆತ ಕಡಿಮೆ ಮಾಡಬಹುದು.",
        "ta": "வயிற்றில் வெதுவெதுப்பான ஒத்தடம் பிடிப்பைத் தணிக்கலாம்.",
        "te": "పొట్టపై గోరువెచ్చని కాపడం పెడితే నొప్పి తగ్గవచ్చు.",
    },
    "Do not lie down right after eating; keep the head raised when resting.": {
        "hi": "खाने के तुरंत बाद न लेटें; आराम करते समय सिर ऊँचा रखें।",
        "kn": "ಊಟವಾದ ತಕ್ಷಣ ಮಲಗಬೇಡಿ; ವಿಶ್ರಾಂತಿ ಪಡೆಯುವಾಗ ತಲೆಯನ್ನು ಎತ್ತರದಲ್ಲಿಡಿ.",
        "ta": "சாப்பிட்டவுடன் படுக்க வேண்டாம்; ஓய்வெடுக்கும்போது தலையை உயர்த்தி வைத்திருங்கள்.",
        "te": "భోజనం చేసిన వెంటనే పడుకోకండి; విశ్రాంతి తీసుకునేటప్పుడు తల ఎత్తుగా ఉంచండి.",
    },
    "Rest the affected area and apply a warm compress for muscle aches or a cool compress for a fresh strain.": {
        "hi": "प्रभावित हिस्से को आराम दें; मांसपेशियों के दर्द में गर्म सिकाई और ताज़ा मोच में ठंडी सिकाई करें।",
        "kn": "ನೋವಿರುವ ಭಾಗಕ್ಕೆ ವಿಶ್ರಾಂತಿ ನೀಡಿ; ಸ್ನಾಯು ನೋವಿಗೆ ಬೆಚ್ಚಗಿನ ಶಾಖ, ಹೊಸ ಉಳುಕಿಗೆ ತಣ್ಣನೆಯ ಪಟ್ಟಿ ಇಡಿ.",
        "ta": "பாதிக்கப்பட்ட பகுதிக்கு ஓய்வு கொடுங்கள்; தசை வலிக்கு வெதுவெதுப்பான ஒத்தடமும், புதிய சுளுக்குக்குக் குளிர் ஒத்தடமும் கொடுங்கள்.",
        "te": "నొప్పి ఉన్న భాగానికి విశ్రాంతి ఇవ్వండి; కండరాల నొప్పికి గోరువెచ్చని కాపడం, కొత్త బెణుకుకు చల్లని కాపడం పెట్టండి.",
    },
    "Gentle stretching and light movement can help stiffness; stop if the pain increases.": {
        "hi": "हल्का स्ट्रेचिंग और थोड़ी हलचल अकड़न में मदद कर सकती है; दर्द बढ़े तो रुक जाएँ।",
        "kn": "ಮೃದುವಾದ ಸ್ಟ್ರೆಚಿಂಗ್ ಮತ್ತು ಹಗುರ ಚಲನೆ ಬಿಗಿತಕ್ಕೆ ಸಹಾಯ ಮಾಡಬಹುದು; ನೋವು ಹೆಚ್ಚಾದರೆ ನಿಲ್ಲಿಸಿ.",
        "ta": "மென்மையான நீட்டிப்புப் பயிற்சியும் லேசான அசைவும் இறுக்கத்தைக் குறைக்கலாம்; வலி அதிகரித்தால் நிறுத்துங்கள்.",
        "te": "మెల్లగా స్ట్రెచింగ్, తేలికపాటి కదలికలు బిగుసుకుపోవడాన్ని తగ్గించవచ్చు; నొప్పి పెరిగితే ఆపండి.",
    },
    "Paracetamol (acetaminophen) may ease mild pain; follow the package label for the dose.": {
        "hi": "पैरासिटामोल (एसिटामिनोफ़ेन) हल्के दर्द में आराम दे सकती है; खुराक के लिए पैकेट पर दिए निर्देश मानें।",
        "kn": "ಪ್ಯಾರಾಸಿಟಮಾಲ್ (ಅಸಿಟಮಿನೋಫೆನ್) ಸೌಮ್ಯ ನೋವನ್ನು ಶಮನ ಮಾಡಬಹುದು; ಪ್ರಮಾಣಕ್ಕಾಗಿ ಪ್ಯಾಕೆಟ್ ಮೇಲಿನ ಸೂಚನೆಯನ್ನು ಅನುಸರಿಸಿ.",
        "ta": "பாராசிட்டமால் (அசெட்டமினோஃபென்) லேசான வலியைத் தணிக்கலாம்; அளவுக்கு பொதியிலுள்ள குறிப்பைப் பின்பற்றுங்கள்.",
        "te": "పారాసిటమాల్ (అసిటమినోఫెన్) తేలికపాటి నొప్పిని తగ్గించవచ్చు; మోతాదు కోసం ప్యాకెట్‌పై సూచనలను పాటించండి.",
    },
    "Keep the area clean and cool, avoid scratching, and use a fragrance-free moisturiser.": {
        "hi": "उस जगह को साफ़ और ठंडा रखें, खुजलाएँ नहीं, और बिना खुशबू वाला मॉइस्चराइज़र लगाएँ।",
        "kn": "ಆ ಭಾಗವನ್ನು ಸ್ವಚ್ಛವಾಗಿ ಮತ್ತು ತಂಪಾಗಿಡಿ, ಕೆರೆಯಬೇಡಿ, ಸುಗಂಧರಹಿತ ಮಾಯಿಶ್ಚರೈಸರ್ ಬಳಸಿ.",
        "ta": "அந்தப் பகுதியைச் சுத்தமாகவும் குளிர்ச்சியாகவும் வைத்திருங்கள், சொறிய வேண்டாம், வாசனையில்லாத மாய்ஸ்சரைசரைப் பயன்படுத்துங்கள்.",
        "te": "ఆ భాగాన్ని శుభ్రంగా, చల్లగా ఉంచండి, గోకకండి, సువాసన లేని మాయిశ్చరైజర్ వాడండి.",
    },
    "Avoid new soaps, creams or foods you suspect may have triggered it.": {
        "hi": "जिन नए साबुन, क्रीम या खाने से यह शुरू होने का शक हो, उनसे बचें।",
        "kn": "ಇದಕ್ಕೆ ಕಾರಣವಾಗಿರಬಹುದು ಎಂದು ಸಂಶಯವಿರುವ ಹೊಸ ಸಾಬೂನು, ಕ್ರೀಮ್ ಅಥವಾ ಆಹಾರ ತಪ್ಪಿಸಿ.",
        "ta": "இதைத் தூண்டியிருக்கலாம் என்று சந்தேகிக்கும் புதிய சோப்பு, க்ரீம் அல்லது உணவுகளைத் தவிர்க்கவும்.",
        "te": "దీనికి కారణమై ఉండవచ్చని అనుమానించే కొత్త సబ్బులు, క్రీములు లేదా ఆహారాలను మానేయండి.",
    },
    "A cool compress may relieve itching.": {
        "hi": "ठंडी सिकाई खुजली में राहत दे सकती है।",
        "kn": "ತಣ್ಣನೆಯ ಒದ್ದೆ ಬಟ್ಟೆ ಇಡುವುದು ತುರಿಕೆ ಕಡಿಮೆ ಮಾಡಬಹುದು.",
        "ta": "குளிர் ஒத்தடம் அரிப்பைத் தணிக்கலாம்.",
        "te": "చల్లని కాపడం దురదను తగ్గించవచ్చు.",
    },
    "Eat light, balanced meals and avoid alcohol and smoking while you recover.": {
        "hi": "ठीक होने तक हल्का, संतुलित भोजन करें और शराब व धूम्रपान से बचें।",
        "kn": "ಚೇತರಿಸಿಕೊಳ್ಳುವವರೆಗೆ ಹಗುರ, ಸಮತೋಲಿತ ಊಟ ಮಾಡಿ ಮತ್ತು ಮದ್ಯಪಾನ ಹಾಗೂ ಧೂಮಪಾನ ತಪ್ಪಿಸಿ.",
        "ta": "குணமாகும் வரை லேசான, சமச்சீரான உணவு உண்ணுங்கள்; மது, புகைப்பழக்கத்தைத் தவிர்க்கவும்.",
        "te": "కోలుకునే వరకు తేలికపాటి, సమతుల ఆహారం తినండి; మద్యం, ధూమపానానికి దూరంగా ఉండండి.",
    },
    "Keep track of your symptoms and note if anything changes or new symptoms appear.": {
        "hi": "अपने लक्षणों पर नज़र रखें और कोई बदलाव या नया लक्षण दिखे तो लिख लें।",
        "kn": "ನಿಮ್ಮ ಲಕ್ಷಣಗಳನ್ನು ಗಮನಿಸುತ್ತಿರಿ; ಏನಾದರೂ ಬದಲಾದರೆ ಅಥವಾ ಹೊಸ ಲಕ್ಷಣ ಕಂಡರೆ ಗುರುತಿಸಿಕೊಳ್ಳಿ.",
        "ta": "உங்கள் அறிகுறிகளைக் கவனித்து வாருங்கள்; ஏதேனும் மாற்றம் அல்லது புதிய அறிகுறி தோன்றினால் குறித்துக்கொள்ளுங்கள்.",
        "te": "మీ లక్షణాలను గమనిస్తూ ఉండండి; ఏదైనా మార్పు లేదా కొత్త లక్షణం కనిపిస్తే గుర్తుంచుకోండి.",
    },
}

# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #
_DIGITS = {0x0966: "hi", 0x0CE6: "kn", 0x0BE6: "ta", 0x0C66: "te"}


def normalize_digits(text: str) -> str:
    """Devanagari / Kannada / Tamil / Telugu digits -> ASCII."""
    out = []
    for ch in text:
        cp = ord(ch)
        for base in _DIGITS:
            if base <= cp <= base + 9:
                ch = str(cp - base)
                break
        out.append(ch)
    return "".join(out)


def _number_before(text: str, lang: str, end: int) -> Optional[str]:
    """The number (digits, '2-3', or a number word) right before position `end`."""
    head = text[:end].rstrip()
    m = re.search(r"(\d+(?:\s*-\s*\d+)?)\s*$", head)
    if m:
        return re.sub(r"\s+", "", m.group(1))
    for word, n in sorted(_NUM_WORDS.get(lang, {}).items(), key=lambda kv: -len(kv[0])):
        if head.endswith(word):
            return str(n)
    return None


def to_english(text: str, lang: str) -> str:
    """Keyword-spot symptoms, duration and severity in `lang` text and restate them in English.

    Returns "" when nothing was recognised. Used only when the MT model is unavailable.
    """
    if lang not in LANGS or not text.strip():
        return ""
    t = normalize_digits(text)
    found: List[str] = []
    for en, forms in SYMPTOMS.items():
        if en == "pain" and found:
            continue  # generic "pain" only if nothing more specific matched
        if any(f in t for f in forms.get(lang, [])) and en not in found:
            found.append(en)

    duration: Optional[str] = None
    for stem, unit in _UNITS_IN.get(lang, []):
        i = t.find(stem)
        if i > 0:
            n = _number_before(t, lang, i)
            if n:
                plural = "s" if n != "1" else ""
                duration = f"for {n} {unit}{plural}"
                break
    if not duration:
        for word, en in _TIME_WORDS.get(lang, []):
            if word in t:
                duration = en
                break

    severity: Optional[str] = None
    m = re.search(r"(\d{1,2})\s*/\s*10", t)
    if m:
        severity = f"{m.group(1)}/10"
    else:
        for word, level in _SEVERITY_IN.get(lang, []):
            if word in t:
                severity = level
                break

    parts: List[str] = []
    if found:
        parts.append("I have " + ", ".join(found))
    if duration:
        parts.append(duration)
    if severity:
        parts.append(severity)
    if not parts:
        bare = re.fullmatch(r"\s*(\d{1,2})\s*[.!।]?\s*", t)
        return bare.group(1) if bare else ""  # a bare number answers the 1-10 question
    return ". ".join(parts)


def symptom_name(en: str, lang: str) -> str:
    key = _SYMPTOM_ALIASES.get(en.strip().lower(), en.strip().lower())
    forms = SYMPTOMS.get(key, {}).get(lang)
    return forms[0] if forms else en


def duration_text(value: Optional[str], lang: str) -> Optional[str]:
    if not value or value.strip().lower() in ("unspecified", "unknown"):
        return None
    v = value.strip().lower()
    if lang not in LANGS:
        return value
    for core, en in (("last night", "since last night"), ("yesterday", "since yesterday"), ("morning", "since this morning"), ("today", "since this morning")):
        if core in v:
            return _TIME_OUT[en][lang]
    m = re.search(r"(\d+(?:\s*-\s*\d+)?)\s*(hour|hr|day|night|week|month|year)", v)
    if m:
        unit = {"hr": "hour", "night": "day"}.get(m.group(2), m.group(2))
        n = re.sub(r"\s+", "", m.group(1))
        more = "+" if re.search(r"more than|over", v) else ""
        return f"{n}{more} {_UNIT_OUT[lang][unit]}"
    return value


def severity_text(value: Optional[str], lang: str) -> Optional[str]:
    if not value or value.strip().lower() in ("unspecified", "unknown"):
        return None
    v = value.strip().lower()
    if "/" in v or lang not in LANGS:
        return value
    level = _SEVERITY_SYNONYMS.get(v, v)
    return _SEVERITY_OUT.get(level, {}).get(lang, value)


def display_slots(slots: Dict[str, Optional[str]], lang: str) -> Dict[str, Optional[str]]:
    """Slot values as the person should read them in `lang`."""
    syms = [s.strip() for s in (slots.get("symptoms") or "").split(",") if s.strip()]
    return {
        "symptoms": ", ".join(symptom_name(s, lang) for s in syms) if syms else None,
        "duration": duration_text(slots.get("duration"), lang),
        "severity": severity_text(slots.get("severity"), lang),
    }


def summary(symptoms: Sequence[str], duration: Optional[str], severity: Optional[str],
            allergies: Sequence[str], lang: str) -> str:
    sym_t, dur_t, sev_t, alg_t = _SUMMARY[lang]
    out = [sym_t.format(sym=", ".join(symptom_name(s, lang) for s in symptoms) or "—")]
    d = duration_text(duration, lang)
    if d:
        out.append(dur_t.format(dur=d))
    s = severity_text(severity, lang)
    if s:
        out.append(sev_t.format(sev=s))
    if allergies:
        out.append(alg_t.format(x=", ".join(allergies)))
    return " ".join(out)


def remedies(sentences: Sequence[str], lang: str) -> List[str]:
    """Hand translations of curated sentences; sentences without one are dropped."""
    return [REMEDIES[s][lang] for s in sentences if s in REMEDIES and lang in REMEDIES[s]]


def covers(lang: str) -> bool:
    return lang in LANGS
