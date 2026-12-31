# dsh-skill-graft

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-3366CC?style=flat-square&labelColor=2B3245)](LICENSE)
[![DSH plugin](https://img.shields.io/badge/dsh--plugin-✅-green)](https://github.com/topics/dsh-plugin)
[![Node](https://img.shields.io/badge/node-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-339933?style=flat-square&labelColor=2B3245)](#संगतता)

**बाहरी Agent Skill इकोसिस्टम को DeepSeek Harness में सुरक्षित रूप से ग्राफ्ट करें — सप्लाई-चेन ऑडिट, PTC अनुकूलन, एंटी-ट्रंकेशन चंकिंग, कठोर टूल गार्ड और नेटिव प्लगइन ग्रेजुएशन के साथ।**

<!-- automd:compat -->
> संगतता: DSH `^0.4.1-alpha.1` (डिफ़ॉल्ट PTC `run_code` मोड और Cordis 4.3 के साथ संरेखित) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cordis ID `perrylink-skill-graft` · अंतिम सत्यापन `dsh-v0.4.1-alpha.1` (2026-12-30) · कम्युनिटी प्लगइन, DeepSeek से संबद्ध नहीं
<!-- /automd:compat -->

[简体中文](README.md) · [English](README.en.md) · [Español](README.es.md) · [Português](README.pt.md) · [हिन्दी](README.hi.md)

```sh
dsh plugin --profile web add dsh-skill-graft
```

> **पहले 5 मिनट की जांच**: (1) ज़ीरो-कॉन्फ़िग डिफ़ॉल्ट — लॉकफ़ाइल `~/.dsh/skill-graft/dsh-skills-lock.json` (`0o700`/`0o600`) में सहेजी जाती है और आपके प्रोजेक्ट रूट को गंदा नहीं करती; (2) उच्च-जोखिम स्टैटिक चेतावनियों वाले बाहरी स्किल अपने आप `quarantined` (`modelInvocable: false`) में जाते हैं, और स्क्रिप्ट चलाने से पहले `DSH_*` एनवायरनमेंट स्क्रबिंग के साथ SHA-256 अनुमोदन कार्ड अनिवार्य है; (3) कोल्ड रीस्टार्ट पर सभी ग्राफ्ट किए गए स्किल, ट्रस्ट टियर और स्क्रिप्ट अनुमोदन स्वतः पुनर्स्थापित हो जाते हैं।

### इंस्टॉल के बाद सबसे पहले क्या आज़माएँ

> किसी स्थानीय `SKILL.md` या `.mdc` को ऑडिट और इम्पोर्ट करने के लिए `/graft add local:<skill-dir>` चलाएँ, फिर `/graft info <name>` से ऑडिट, चंकिंग व टेलीमेट्री विवरण देखें, या मॉडल से `graft_search` कॉल करवाएँ।

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-skill-graft-flow-v5-dark.svg">
  <img alt="dsh-skill-graft आर्किटेक्चर फ्लो" src="docs/assets/dsh-skill-graft-flow-v5-light.svg" width="100%">
</picture>

## यह क्या है

`dsh-skill-graft` DeepSeek Harness (DSH) `0.4.x` के लिए ज़ीरो-डिपेंडेंसी होस्ट-साइड ESM प्लगइन है। यह बाहरी Agent Skills — GitHub, `skills.sh`, `/.well-known/skills/`, ClawHub, Claude Code (प्लगइन बंडल सहित) और Cursor `.mdc` नियमों — को सुरक्षित और नियतात्मक ढंग से DSH के नेटिव रनटाइम में जोड़ता है।

**ज़िम्मेदारी का स्पष्ट विभाजन: निष्पादन अलगाव आधिकारिक sandbox का काम है, सामान्य प्रॉम्प्ट-इंजेक्शन व सीक्रेट सुरक्षा `dsh-defend` / `dsh-security-pack` का काम है, और बाहरी Skill प्रवेश, PTC अनुकूलन, चंकिंग व ग्रेजुएशन इस पैकेज की ज़िम्मेदारी है।**

## 3 चरणों में शुरुआत

### 1. इंस्टॉल करें

```sh
# npm से (प्रकाशन के बाद अनुशंसित)
dsh plugin --profile web add dsh-skill-graft

# या स्थानीय रिपॉज़िटरी से (विकास / सत्यापन)
dsh plugin --profile web add D:\DSHproject\repos\dsh-skill-graft --ignore-scripts
```

### 2. न्यूनतम कॉन्फ़िगरेशन (बिना कॉन्फ़िग के तैयार)

```yaml
- insert:
    - id: perrylink-skill-graft
      name: dsh-skill-graft
      config:
        dshHome: ""
        lockfilePath: ""
        autoHydrate: true
        volatileConfig:
          defaultTimeoutMs: 30000
          catalogBudgetChars: 8000
```

### 3. सत्यापन और अनइंस्टॉल

```sh
# macOS / Linux
dsh --profile web --dump-config | grep -A3 'id: perrylink-skill-graft'

# Windows PowerShell
dsh --profile web --dump-config | Select-String -Pattern 'id: perrylink-skill-graft' -Context 0,3

# अनइंस्टॉल: dsh plugin --profile web remove dsh-skill-graft
```

### DSH Desktop मार्केटप्लेस से इंस्टॉल करें

सभी PerryLink प्लगइन DSH Desktop के अंतर्निहित मार्केटप्लेस में देखे जा सकते हैं: **Marketplace → Sources → Add Source → पेस्ट करें** `https://perrylink-dsh-catalog.perrylink.workers.dev/catalog-source.json` **→ चुनें**।

## मुख्य क्षमताएँ

- **मल्टी-सोर्स डिस्कवरी व सुरक्षित अनपैकिंग**: नेस्टेड `**/SKILL.md` (गहराई `<= 4`) और `.cursor/rules/*.mdc` खोजता है; Claude Code प्लगइन से केवल `skills/` और `commands/` निकालता है; सख्त allowlist, `GIT_CONFIG_NOSYSTEM=1` व 40-अक्षर SHA फ़ेच से GitHub क्लोन को सुरक्षित रखता है; ClawHub के `install`/`postinstall` हटाकर क्वारंटीन में रखता है।
- **Layer 1 सुरक्षा गेट और एटॉमिक v2 लॉकफ़ाइल**: `SEC-001`–`SEC-011` (पाथ ट्रैवर्सल, सिमलिंक, छिपे Unicode, `curl \ | sh`, PowerShell `iwr/irm | iex` / `-enc`, `base64 -d | sh` अवरुद्ध); लॉकफ़ाइल और टेलीमेट्री `writeFileAtomic` से एटॉमिक रूप से सहेजे जाते हैं।
- **BM25 खोज (EN/CJK), PTC और एंटी-ट्रंकेशन चंकिंग**: `graft_search` ज़ीरो-डिपेंडेंसी BM25 उपयोग करता है; `run_code` के लिए `tools.*` मैपिंग जोड़ता है; `6,000` अक्षरों से बड़े दस्तावेज़ चंक करता है और `graft_read_section` / `graft_run_script` त्रुटियों में `recoveryHint` देता है।
- **सत्र-स्तरीय टूल गार्ड, डबल-लेयर KV-Cache `.mdc` व एंटी-कॉम्पैक्शन एंकर**: `ctx.tools.guard()` ग्लोबल व सत्र स्कोप मिलाता है; `.mdc` को स्टैटिक (`order: 130`) व डायनामिक (`order: 260`) स्लॉट में बाँटता है, `<active_grafted_skills>` (`order: 265`) जोड़ता है और Cordis `4.0.0-rc.17` अग्रिम संगतता (ड्यूल `provide`, Standard Schema V1 `schema`, `fiber.signal` रद्दीकरण) प्रदान करता है।
- **SHA-256 स्क्रिप्ट अनुमोदन व अलग `fork` रनर**: `graft_run_script` `scripts/` के भीतर `realpath` जांचता है, पहली बार चलाने पर SHA-256 अनुमोदन कार्ड दिखाता है, `DSH_*` वेरिएबल हटाता है और LEV-7 बैकग्राउंड जॉब्स समर्थन देता है; `graft_run_forked` `context: fork` स्किल को रीड-ओनली सब-एजेंट में चलाता है।
- **नेटिव बंडल ग्रेजुएशन**: 7-दिवसीय उपयोग टेलीमेट्री और CLI फ़्लैग निष्कर्षण के साथ अधिक उपयोग वाले स्क्रिप्ट स्किल को स्वतंत्र DSH `0.4.x` `dsh.bundle` प्लगइन में कंपाइल करता है।

## कमांड और टूल

| प्रकार | नाम | समवर्तीता / अनुमोदन | विवरण |
| --- | --- | --- | --- |
| स्लैश कमांड | `/graft add <spec>` | लॉकफ़ाइल लेखन | `local:`, `github:`, `skills.sh:`, `/.well-known/skills/` या `clawhub:` से ऑडिट व इम्पोर्ट (उद्धृत स्पेस पथ समर्थित) |
| स्लैश कमांड | `/graft list` | केवल पठन | ग्राफ्ट किए गए स्किल, प्रकार, ट्रस्ट टियर और चंकिंग स्थिति सूचीबद्ध करें |
| स्लैश कमांड | `/graft info <name>` | केवल पठन | स्रोत, चंकिंग, अवरुद्ध टूल, ड्रॉप फ़ील्ड और 7-दिन टेलीमेट्री देखें |
| स्लैश कमांड | `/graft update [name]` | लॉकफ़ाइल लेखन | एक या सभी ग्राफ्ट किए गए स्किल को पुनः ऑडिट व अपडेट करें |
| स्लैश कमांड | `/graft deactivate [name]` | मेमोरी में | सक्रिय `tools.guard` प्रतिबंध हटाएँ |
| स्लैश कमांड | `/graft audit <dir>` | केवल पठन | स्थानीय डायरेक्टरी पर Layer 1 स्टैटिक ऑडिट व v2 SHA-256 चलाएँ |
| स्लैश कमांड | `/graft trust <name> <tier>` | लॉकफ़ाइल लेखन | ट्रस्ट टियर (`quarantined` / `sandboxed` / `trusted`) लाइव अपडेट करें |
| स्लैश कमांड | `/graft remove <name>` | लॉकफ़ाइल लेखन | ग्राफ्ट किया गया स्किल हटाएँ, गार्ड मुक्त करें और लॉकफ़ाइल अपडेट करें |
| स्लैश कमांड | `/graft graduate <name> <outDir> [--mask]` | डिस्क लेखन | अधिक उपयोग वाले स्किल (`scripts/` सहित) को चलने योग्य DSH `0.4.x` `dsh.bundle` में कंपाइल करें; `--mask` मूल प्रविष्टि छिपाता है |
| एजेंट टूल | `graft_search` | समवर्ती-सुरक्षित | ग्राफ्ट किए गए स्किल खोजें (डिफ़ॉल्ट रूप से `quarantined` बाहर) |
| एजेंट टूल | `graft_read_section` | समवर्ती-सुरक्षित | `sectionId` से खंड या `references/` दस्तावेज़ पढ़ें |
| एजेंट टूल | `graft_inspect` | समवर्ती-सुरक्षित | स्थानीय डायरेक्टरी पर Layer 1 ऑडिट व हैश गणना |
| एजेंट टूल | `graft_run_script` | गैर-समवर्ती · अनुमोदन | स्वच्छ एनवायरनमेंट में SHA-256 अनुमोदित `scripts/` स्क्रिप्ट चलाएँ |
| एजेंट टूल | `graft_run_forked` | समवर्ती-सुरक्षित | रीड-ओनली अलग DSH सब-एजेंट में `context: fork` स्किल चलाएँ |

## सुरक्षा और संगतता

- **सीमाएँ**: DSH प्लगइन होस्ट प्रोसेस साझा करते हैं; `ctx.sandbox` फ़ाइल लेखन सीमित करता है, OS-स्तरीय नेटवर्क फ़ायरवॉल नहीं है। विवरण के लिए [SECURITY.md](SECURITY.md) और [ARCHITECTURE.md](ARCHITECTURE.md) देखें।
- **घोषित क्षमताएँ**: `fs:read`, `fs:write`, `subprocess`, `network:egress`, `credentials:read`, `system-prompt:write`, `tools:register` और लेबल `prompt-modification` (केवल `globs` से मेल खाने वाले `.mdc` पैसिव नियमों के लिए)।
- **संगतता**: DSH `^0.4.1-alpha.1` (`DSC-14` `DSH-ENTRY runtime` PASS, 31 रिग्रेशन टेस्ट और `scripts/e2e-smoke.mjs` E2E सूट), Cordis 4.3 + `4.0.0-rc.17` अग्रिम संगतता, Node.js `^24.22.3 || >=26.13.1`, Windows / macOS / Linux।

## विकास और लाइसेंस

```sh
npm test
```

**Apache-2.0** लाइसेंस के अंतर्गत ओपन-सोर्स (देखें [LICENSE](LICENSE))।

<!-- automd:compatible-skills -->
### सत्यापित संगत बाहरी Skills (278/311 रिपॉज़िटरी, 89.4%)

**311 बाहरी रिपॉज़िटरी** पर स्वचालित सैंडबॉक्स सत्यापन: **278 रिपॉज़िटरी संगत (89.4%; टाइमआउट छोड़कर 89.4%)** और **18,354+ व्यक्तिगत Skills** सुरक्षित रूप से स्वीकृत।

- प्रमुख सत्यापित रिपॉज़िटरी: `github:mattpocock/skills` (39) · `github:obra/superpowers` (15) · `github:multica-ai/andrej-karpathy-skills` (2) · `github:DietrichGebert/ponytail` (15) · `github:anthropics/skills` (18) · `github:nextlevelbuilder/ui-ux-pro-max-skill` (13)
- पूर्ण सूची और `/graft add` कमांड: [docs/COMPATIBLE_SKILLS.md](docs/COMPATIBLE_SKILLS.md)
<!-- /automd:compatible-skills -->
