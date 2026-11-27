"""Vetted static strings (emergency text, follow-up questions, disclaimer).

These are deliberately NOT machine-translated: the Dravidian MarianMT models
score very low (en->kn BLEU ~4.7), and emergency / disclaimer wording must not
be garbled. Have a native speaker review them before production use.
"""
from __future__ import annotations

from typing import Dict, List

PHRASES: Dict[str, Dict[str, object]] = {
    "en": {
        "h_assessment": "Assessment",
        "h_remedies": "Suggested self-care (over-the-counter / home care)",
        "h_doctor": "When to see a doctor",
        "doctor_items": [
            "If symptoms last more than 3 days or get worse",
            "If you develop a high fever, trouble breathing, or severe pain",
            "If you are pregnant, elderly, or have a long-term illness, check with a doctor before taking any medicine",
        ],
        "not_diagnosis": "This is general guidance, not a diagnosis.",
        "disclaimer": "⚠️ MEDICAL DISCLAIMER: I am an AI, not a doctor. Consult a healthcare provider.",
        "emergency": (
            "## 🚨 Emergency Alert\n\nYour symptoms may indicate a **medical emergency**. "
            "Call **112** or **108** right now or go to the nearest emergency room. "
            "Do not wait or try home remedies."
        ),
        "allergy_note": "Allergies noted from your prescription: {x}. Avoid anything containing them.",
        "ask_symptoms": "Please tell me what symptoms you are experiencing.",
        "ask_duration": "How long have you had these symptoms? (for example: 2 days, 1 week)",
        "ask_severity": "On a scale of 1 to 10, how severe is it?",
    },
    "hi": {
        "h_assessment": "आकलन",
        "h_remedies": "सुझाए गए घरेलू उपाय और बिना पर्चे की दवाएँ",
        "h_doctor": "डॉक्टर को कब दिखाएँ",
        "doctor_items": [
            "अगर लक्षण 3 दिन से ज़्यादा रहें या बिगड़ जाएँ",
            "अगर तेज़ बुखार, साँस लेने में तकलीफ़ या तेज़ दर्द हो",
            "अगर आप गर्भवती हैं, बुज़ुर्ग हैं या कोई पुरानी बीमारी है, तो कोई भी दवा लेने से पहले डॉक्टर से पूछें",
        ],
        "not_diagnosis": "यह सामान्य मार्गदर्शन है, निदान नहीं।",
        "disclaimer": "⚠️ चिकित्सा अस्वीकरण: मैं एक एआई हूँ, डॉक्टर नहीं। कृपया किसी स्वास्थ्य सेवा प्रदाता से परामर्श करें।",
        "emergency": (
            "## 🚨 आपातकालीन चेतावनी\n\nआपके लक्षण **चिकित्सा आपातकाल** का संकेत हो सकते हैं। "
            "तुरंत **112** या **108** पर कॉल करें या नज़दीकी अस्पताल के आपातकालीन विभाग में जाएँ। "
            "इंतज़ार न करें और घरेलू उपाय न आज़माएँ।"
        ),
        "allergy_note": "आपके पर्चे में दर्ज एलर्जी: {x}। इनसे युक्त कुछ भी न लें।",
        "ask_symptoms": "कृपया बताइए आपको कौन-से लक्षण हैं।",
        "ask_duration": "ये लक्षण आपको कितने समय से हैं? (जैसे: 2 दिन, 1 सप्ताह)",
        "ask_severity": "1 से 10 के पैमाने पर यह कितना गंभीर है?",
    },
    "kn": {
        "h_assessment": "ಮೌಲ್ಯಮಾಪನ",
        "h_remedies": "ಸೂಚಿತ ಮನೆಮದ್ದು ಮತ್ತು ಚೀಟಿ ಇಲ್ಲದೆ ಸಿಗುವ ಔಷಧಗಳು",
        "h_doctor": "ವೈದ್ಯರನ್ನು ಯಾವಾಗ ಭೇಟಿ ಮಾಡಬೇಕು",
        "doctor_items": [
            "ಲಕ್ಷಣಗಳು 3 ದಿನಗಳಿಗಿಂತ ಹೆಚ್ಚು ಕಾಲ ಇದ್ದರೆ ಅಥವಾ ಹೆಚ್ಚಾದರೆ",
            "ತೀವ್ರ ಜ್ವರ, ಉಸಿರಾಟದ ತೊಂದರೆ ಅಥವಾ ತೀವ್ರ ನೋವು ಕಾಣಿಸಿಕೊಂಡರೆ",
            "ನೀವು ಗರ್ಭಿಣಿಯಾಗಿದ್ದರೆ, ವಯಸ್ಸಾದವರಾಗಿದ್ದರೆ ಅಥವಾ ದೀರ್ಘಕಾಲದ ಕಾಯಿಲೆ ಇದ್ದರೆ, ಯಾವುದೇ ಔಷಧಿ ತೆಗೆದುಕೊಳ್ಳುವ ಮೊದಲು ವೈದ್ಯರನ್ನು ಕೇಳಿ",
        ],
        "not_diagnosis": "ಇದು ಸಾಮಾನ್ಯ ಮಾರ್ಗದರ್ಶನ, ರೋಗನಿರ್ಣಯವಲ್ಲ.",
        "disclaimer": "⚠️ ವೈದ್ಯಕೀಯ ಹಕ್ಕುತ್ಯಾಗ: ನಾನು ಒಬ್ಬ AI, ವೈದ್ಯನಲ್ಲ. ದಯವಿಟ್ಟು ಆರೋಗ್ಯ ಸೇವಾ ಪೂರೈಕೆದಾರರನ್ನು ಸಂಪರ್ಕಿಸಿ.",
        "emergency": (
            "## 🚨 ತುರ್ತು ಎಚ್ಚರಿಕೆ\n\nನಿಮ್ಮ ಲಕ್ಷಣಗಳು **ವೈದ್ಯಕೀಯ ತುರ್ತು ಪರಿಸ್ಥಿತಿ** ಆಗಿರಬಹುದು. "
            "ತಕ್ಷಣ **112** ಅಥವಾ **108** ಗೆ ಕರೆ ಮಾಡಿ ಅಥವಾ ಹತ್ತಿರದ ತುರ್ತು ಚಿಕಿತ್ಸಾ ವಿಭಾಗಕ್ಕೆ ಹೋಗಿ. "
            "ಕಾಯಬೇಡಿ, ಮನೆಮದ್ದು ಪ್ರಯತ್ನಿಸಬೇಡಿ."
        ),
        "allergy_note": "ನಿಮ್ಮ ಪ್ರಿಸ್ಕ್ರಿಪ್ಷನ್‌ನಲ್ಲಿ ದಾಖಲಾದ ಅಲರ್ಜಿಗಳು: {x}. ಇವುಗಳನ್ನು ಹೊಂದಿರುವ ಯಾವುದನ್ನೂ ತೆಗೆದುಕೊಳ್ಳಬೇಡಿ.",
        "ask_symptoms": "ದಯವಿಟ್ಟು ನಿಮಗೆ ಯಾವ ಲಕ್ಷಣಗಳಿವೆ ಎಂದು ತಿಳಿಸಿ.",
        "ask_duration": "ಈ ಲಕ್ಷಣಗಳು ಎಷ್ಟು ಸಮಯದಿಂದ ಇವೆ? (ಉದಾ: 2 ದಿನ, 1 ವಾರ)",
        "ask_severity": "1 ರಿಂದ 10 ರ ಮಾಪನದಲ್ಲಿ ಇದು ಎಷ್ಟು ತೀವ್ರವಾಗಿದೆ?",
    },
    "ta": {
        "h_assessment": "மதிப்பீடு",
        "h_remedies": "பரிந்துரைக்கப்படும் வீட்டு வைத்தியம் மற்றும் மருந்துச்சீட்டு இல்லாமல் கிடைக்கும் மருந்துகள்",
        "h_doctor": "மருத்துவரை எப்போது அணுக வேண்டும்",
        "doctor_items": [
            "அறிகுறிகள் 3 நாட்களுக்கு மேல் நீடித்தால் அல்லது மோசமடைந்தால்",
            "கடுமையான காய்ச்சல், மூச்சுவிடச் சிரமம் அல்லது கடுமையான வலி ஏற்பட்டால்",
            "நீங்கள் கர்ப்பமாக இருந்தால், முதியவராக இருந்தால் அல்லது நீண்டகால நோய் இருந்தால், எந்த மருந்தையும் எடுப்பதற்கு முன் மருத்துவரிடம் கேளுங்கள்",
        ],
        "not_diagnosis": "இது பொதுவான வழிகாட்டுதல், நோய்கண்டறிதல் அல்ல.",
        "disclaimer": "⚠️ மருத்துவ மறுப்பு: நான் ஒரு AI, மருத்துவர் அல்ல. தயவுசெய்து சுகாதார நிபுணரை அணுகவும்.",
        "emergency": (
            "## 🚨 அவசர எச்சரிக்கை\n\nஉங்கள் அறிகுறிகள் **மருத்துவ அவசரநிலையை** குறிக்கலாம். "
            "உடனடியாக **112** அல்லது **108** ஐ அழைக்கவும் அல்லது அருகிலுள்ள அவசர சிகிச்சைப் பிரிவுக்குச் செல்லவும். "
            "காத்திருக்க வேண்டாம், வீட்டு வைத்தியம் செய்ய வேண்டாம்."
        ),
        "allergy_note": "உங்கள் மருந்துச்சீட்டில் குறிப்பிடப்பட்ட ஒவ்வாமைகள்: {x}. இவை உள்ள எதையும் எடுக்க வேண்டாம்.",
        "ask_symptoms": "உங்களுக்கு என்ன அறிகுறிகள் உள்ளன என்று தயவுசெய்து சொல்லுங்கள்.",
        "ask_duration": "இந்த அறிகுறிகள் எவ்வளவு காலமாக உள்ளன? (எ.கா: 2 நாட்கள், 1 வாரம்)",
        "ask_severity": "1 முதல் 10 வரையிலான அளவில் இது எவ்வளவு கடுமையாக உள்ளது?",
    },
    "te": {
        "h_assessment": "అంచనా",
        "h_remedies": "సూచించిన ఇంటి చిట్కాలు మరియు ప్రిస్క్రిప్షన్ లేకుండా దొరికే మందులు",
        "h_doctor": "డాక్టర్‌ను ఎప్పుడు కలవాలి",
        "doctor_items": [
            "లక్షణాలు 3 రోజుల కంటే ఎక్కువ ఉంటే లేదా ఎక్కువైతే",
            "తీవ్రమైన జ్వరం, శ్వాస తీసుకోవడంలో ఇబ్బంది లేదా తీవ్రమైన నొప్పి వస్తే",
            "మీరు గర్భవతి అయితే, వృద్ధులైతే లేదా దీర్ఘకాలిక వ్యాధి ఉంటే, ఏ మందు వేసుకునే ముందైనా డాక్టర్‌ను అడగండి",
        ],
        "not_diagnosis": "ఇది సాధారణ మార్గదర్శకం, వ్యాధి నిర్ధారణ కాదు.",
        "disclaimer": "⚠️ వైద్య నిరాకరణ: నేను ఒక AI ని, డాక్టర్‌ను కాదు. దయచేసి ఆరోగ్య సంరక్షణ నిపుణుడిని సంప్రదించండి.",
        "emergency": (
            "## 🚨 అత్యవసర హెచ్చరిక\n\nమీ లక్షణాలు **వైద్య అత్యవసర పరిస్థితిని** సూచించవచ్చు. "
            "వెంటనే **112** లేదా **108** కు కాల్ చేయండి లేదా సమీపంలోని అత్యవసర విభాగానికి వెళ్లండి. "
            "వేచి ఉండకండి, ఇంటి చిట్కాలు ప్రయత్నించకండి."
        ),
        "allergy_note": "మీ ప్రిస్క్రిప్షన్‌లో నమోదైన అలెర్జీలు: {x}. వీటిని కలిగి ఉన్న ఏదీ తీసుకోకండి.",
        "ask_symptoms": "దయచేసి మీకు ఏ లక్షణాలు ఉన్నాయో చెప్పండి.",
        "ask_duration": "ఈ లక్షణాలు ఎంతకాలంగా ఉన్నాయి? (ఉదా: 2 రోజులు, 1 వారం)",
        "ask_severity": "1 నుండి 10 స్కేల్‌లో ఇది ఎంత తీవ్రంగా ఉంది?",
    },
}


def phrase(lang: str, key: str) -> str:
    table = PHRASES.get(lang) or PHRASES["en"]
    value = table.get(key, PHRASES["en"][key])
    return value if isinstance(value, str) else str(value)


def phrase_list(lang: str, key: str) -> List[str]:
    table = PHRASES.get(lang) or PHRASES["en"]
    value = table.get(key, PHRASES["en"][key])
    return list(value) if isinstance(value, list) else [str(value)]


def question_for(slot: str, lang: str) -> str:
    key = {"symptoms": "ask_symptoms", "duration": "ask_duration", "severity": "ask_severity"}[slot]
    return phrase(lang, key)
