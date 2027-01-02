<div align="center">

# dsh-skill-graft

**DeepSeek Harness में बाहरी Agent Skills को सुरक्षित रूप से जोड़ने का नेटिव रनटाइम**

`v0.5.1` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · **हिन्दी** · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> संगतता: DSH `^0.4.1-alpha.1` (डिफ़ॉल्ट PTC `run_code` मोड और Cordis 4.3 के अनुकूल) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · सत्यापित `dsh-v0.4.1-alpha.1` (2026-12-30)
<!-- /automd:compat -->

## समस्या और उद्देश्य

बाहरी `SKILL.md`, `skills.sh`, ClawHub, Claude Code प्लगइन्स या Cursor `.mdc` को सीधे एजेंट प्रॉम्प्ट में डालने से सप्लाई-चेन जोखिम, कॉन्टेक्स्ट ट्रंकेशन, नाम टकराव और अनियंत्रित स्क्रिप्ट निष्पादन का खतरा होता है। `dsh-skill-graft` (Cordis ID `perrylink-skill-graft`) DSH `0.4.x` के लिए **शून्य-निर्भरता होस्ट-साइड रनटाइम** है जो **स्टैटिक सुरक्षा ऑडिट, PTC अनुकूलन, एंटी-ट्रंकेशन चंकिंग, सेशन-स्तरीय मोनोटोनिक गार्ड और नेटिव बंडल ग्रेजुएशन** प्रदान करता है।

- **शून्य प्रोजेक्ट प्रदूषण व ऑटो-हाइड्रेशन**: लॉकफ़ाइल `~/.dsh/skill-graft/dsh-skills-lock.json` (`0o600`) और स्नैपशॉट `~/.dsh/skill-graft/store/<sha256>/` (`0o700`) में सहेजे जाते हैं और रीस्टार्ट पर स्वतः बहाल होते हैं।
- **Layer 1 सप्लाई-चेन गेट व TOCTOU पुनः-जाँच**: `SEC-001`–`SEC-011` नियम पाथ ट्रैवर्सल, सिमलिंक एस्केप, छिपे वर्ण व पाइप शेल डाउनलोड रोकते हैं; स्क्रिप्ट निष्पादन से पहले SHA-256 अनुमोदन, निष्पादन से ठीक पहले हैश पुनः-जाँच (`TOCTOU_HASH_MISMATCH`) और `DSH_*` पर्यावरण चर सफ़ाई होती है।
- **इन-बिल्ट स्किल्स सुरक्षित**: `GraftSkillProvider` (rank `250`) इन-बिल्ट स्किल्स को ओवरराइड नहीं करता और टकराव पर `graft-<source>-<name>` नाम देता है।

## आर्किटेक्चर और डेटा प्रवाह

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-skill-graft-flow-v5-light.svg">
  <img alt="dsh-skill-graft आर्किटेक्चर प्रवाह" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

1. **ऑडिट और प्रवेश (Audit & Admit)**: `/graft add <spec>` `local:`, `github:`, `skills.sh:`, `/.well-known/skills/`, `clawhub:` और Cursor `.mdc` को Layer 1 स्टैटिक स्कैन के बाद v2 SHA-256 स्टोर व एटॉमिक लॉकफ़ाइल में सहेजता है।
2. **नॉर्मलाइज़ और रूट (Normalize & Route)**: `6,000` वर्णों से लंबे दस्तावेज़ों को चंक करता है, PTC `run_code` के अनुकूल बनाता है, और `.mdc` नियमों को दोहरे KV-Cache स्लॉट (`order: 130` / `260`) व `order: 265` `<active_grafted_skills>` एंकर में रखता है।
3. **नियंत्रित निष्पादन (Guard & Run)**: `disallowed-tools` वाले स्किल पर सेशन-व्यापी `ctx.tools.guard()` सक्रिय होता है; `graft_run_script` SHA-256 अनुमोदन + TOCTOU पुनः-जाँच + न्यूनतम पर्यावरण चर के साथ चलता है; `context: fork` को रीड-ओनली `graft_run_forked` सब-एजेंट में चलाया जाता है।
4. **टेलीमेट्री और नेटिव ग्रेजुएशन**: 7-दिवसीय उपयोग `telemetry.json` में सहेजा जाता है और सीमा पार होने पर `/graft graduate <name> <outDir>` से नेटिव `dsh.bundle` बनाया जा सकता है।

<!-- automd:compatible-skills -->
> स्वतंत्र सैंडबॉक्स में **311 बाहरी रिपॉज़िटरी** पर स्वचालित ऑडिट व खोज सत्यापन: **278 रिपॉज़िटरी संगत (89.4%)**, **18,354+ एकल स्किल्स** सुरक्षित रूप से स्वीकृत। पूर्ण सूची: [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md)।
<!-- /automd:compatible-skills -->

## त्वरित शुरुआत

### 1. प्लगइन इंस्टॉल करें

```bash
dsh plugin --profile web add dsh-skill-graft
```

### 2. माउंट सत्यापित करें

```powershell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3
```

### 3. पहला कमांड आज़माएँ

सत्र में लिखें:
> `/graft add local:<आपकी-स्किल-निर्देशिका>` चलाकर लोकल `SKILL.md` / `.mdc` का ऑडिट व इम्पोर्ट करें, फिर `/graft info <name>` से विवरण देखें या `graft_search` से खोजें।

अनइंस्टॉल: `dsh plugin --profile web remove dsh-skill-graft`।

## मुख्य क्षमताएँ और सुरक्षा सीमाएँ

| प्रवेश प्रकार | नाम | सुरक्षा तंत्र और उद्देश्य |
| :--- | :--- | :--- |
| स्लैश कमांड | `/graft add \| list \| info \| update` | मल्टी-सोर्स खोज व सुरक्षित अनपैकिंग (Claude `hooks`/`bin` हटाना, ClawHub `install` को अलग कर `quarantined` में रखना) |
| स्लैश कमांड | `/graft audit \| trust \| deactivate \| remove \| gc \| graduate` | Layer 1 ऑडिट, ट्रस्ट टियर अपडेट, `tools.guard` रिलीज़, ऑर्फ़न स्नैपशॉट GC और नेटिव `dsh.bundle` ग्रेजुएशन |
| एजेंट टूल | `graft_search` / `graft_read_section` / `graft_inspect` | शून्य-निर्भरता BM25 खोज (क्वारंटाइन छोड़कर), ट्रैवर्सल-सुरक्षित सेक्शन/रेफ़रेंस रीडर (`recoveryHint`), लोकल ऑडिट |
| एजेंट टूल | `graft_run_script` / `graft_run_forked` | SHA-256 अनुमोदन + निष्पादन-पूर्व TOCTOU पुनः-जाँच + `DSH_*` सफ़ाई; `context: fork` रीड-ओनली सब-एजेंट आइसोलेशन |

विस्तृत आर्किटेक्चर व थ्रेट मॉडल: [ARCHITECTURE.md](ARCHITECTURE.md) और [SECURITY.md](SECURITY.md)।

## कॉन्फ़िगरेशन

| कुंजी | डिफ़ॉल्ट | विवरण |
| :--- | :--- | :--- |
| `dshHome` | `$DSH_HOME` या `~/.dsh` | कंटेंट-एड्रेस्ड स्टोर और डिफ़ॉल्ट लॉकफ़ाइल की रूट निर्देशिका |
| `lockfilePath` | `<dshHome>/skill-graft/dsh-skills-lock.json` | कस्टम लॉकफ़ाइल पथ; डिस्क पर्सिस्टेंस बंद करने के लिए `null` या `false` सेट करें |
| `telemetryPath` | `<dirname(lockfilePath)>/telemetry.json` | 7-दिवसीय टेलीमेट्री पथ; केवल मेमोरी के लिए `null` या `false` सेट करें |
| `storeRoot` | `<dshHome>/skill-graft/store` | कंटेंट-एड्रेस्ड स्नैपशॉट स्टोर (`0o700` के साथ स्वतः निर्मित) |
| `autoHydrate` | `true` | स्टार्टअप पर लॉकफ़ाइल से स्किल्स और ट्रस्ट टियर स्वतः बहाल करें |
| `projectionStateSchema` | `undefined` | वैकल्पिक Zod schema; `ctx.sessionProjections` पर पर्सिस्टेंट फ़ोल्डर पंजीकृत करने हेतु |
| `volatileConfig.defaultTimeoutMs` | `30000` | रिमोट फ़ेच और स्क्रिप्ट अनुमोदन के लिए डिफ़ॉल्ट टाइमआउट (मि.से.) |
| `volatileConfig.catalogBudgetChars` | `8000` | स्किल कैटलॉग इंडेक्स के लिए वर्ण बजट |
| `volatileConfig.graduationCallThreshold7d` | `20` | नेटिव ग्रेजुएशन सुझाने हेतु 7-दिवसीय कॉल सीमा |
| `volatileConfig.graduationScriptThreshold7d` | `10` | नेटिव ग्रेजुएशन सुझाने हेतु 7-दिवसीय स्क्रिप्ट निष्पादन सीमा |

संपूर्ण टाइप परिभाषाएँ [types.d.ts](types.d.ts) में देखें।

## विकास और लाइसेंस

```bash
# सभी यूनिट टेस्ट और 11-भाषा README सिंक जाँच चलाएँ
npm run check

# E2E स्मोक टेस्ट चलाएँ
npm run test:e2e
```

- **आवश्यकताएँ**: Node `^24.22.3 || >=26.13.1`, DSH `^0.4.1-alpha.1`
- **घोषित अनुमतियाँ**: `fs:read`, `fs:write`, `subprocess`, `network:egress`, `credentials:read`, `system-prompt:write`, `tools:register`
- **लाइसेंस**: [Apache-2.0](LICENSE)
