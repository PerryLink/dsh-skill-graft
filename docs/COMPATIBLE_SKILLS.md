# Verified Compatible External Agent Skills

> Automated sandbox verification against **311 deduplicated external repositories** (last verified: `2026-12-31`, DSH `0.4.1-alpha.1`). Every repository below was audited by Layer 1 supply-chain rules (`SEC-001`–`SEC-011`), normalized, indexed via BM25 `graft_search`, and verified for chunking/`references/` reads inside an isolated temporary sandbox without executing any external scripts.

## Summary

| Metric | Value |
| --- | ---: |
| Total Repositories Probed | **311** |
| Compatible Repositories (`PASS` + `PASS_QUARANTINED`) | **278 (89.4%)** |
| Reachable Pass Rate (excluding 0 clone timeouts) | **278 / 311 (89.4%)** |
| Clean Sandboxed (`PASS`) | 154 |
| Quarantined Isolation (`PASS_QUARANTINED`) | 124 |
| Total Individual Skills Admitted | **18,354** |
| Expected Security Blocks (`SEC-001`–`SEC-011`) | 33 |
| Unresolved Importer/Normalizer/Runtime Gaps | **0** |

### Breakdown by Source Ecosystem

| Ecosystem | Probed | Compatible | `PASS` | `PASS_QUARANTINED` | Security Blocked | Timeout | Rate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| GitHub Top Repositories | 150 | **132** | 75 | 57 | 18 | 0 | 88.0% |
| Claude Agent Skills Ecosystem | 100 | **91** | 65 | 26 | 9 | 0 | 91.0% |
| WorkBuddy Skills Ecosystem | 29 | **23** | 12 | 11 | 6 | 0 | 79.3% |
| ClawHub Registry Skills | 30 | **30** | 0 | 30 | 0 | 0 | 100.0% |
| Cursor `.mdc` Rules | 1 | **1** | 1 | 0 | 0 | 0 | 100.0% |
| skills.sh Registry | 1 | **1** | 1 | 0 | 0 | 0 | 100.0% |

## How to Install Any Skill Below

Run `/graft add <specifier>` inside a DSH session. Skills marked `quarantined` are admitted into the isolated tier (`modelInvocable: false`) until you inspect them with `/graft info <name>` and explicitly promote or invoke them.

## GitHub Top Repositories (132)

| Repository / Source | Stars | Admitted Skills | Security Tier | Install Command |
| --- | ---: | ---: | --- | --- |
| [github:mattpocock/skills](https://github.com/mattpocock/skills) | 361,735 | 39 | `quarantined` | `/graft add github:mattpocock/skills` |
| [github:obra/superpowers](https://github.com/obra/superpowers) | 345,837 | 15 | `sandboxed` | `/graft add github:obra/superpowers` |
| [github:multica-ai/andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills) | 244,043 | 2 | `sandboxed` | `/graft add github:multica-ai/andrej-karpathy-skills` |
| [github:DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | 222,308 | 15 | `sandboxed` | `/graft add github:DietrichGebert/ponytail` |
| [github:anthropics/skills](https://github.com/anthropics/skills) | 213,662 | 18 | `quarantined` | `/graft add github:anthropics/skills` |
| [github:nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | 176,259 | 13 | `sandboxed` | `/graft add github:nextlevelbuilder/ui-ux-pro-max-skill` |
| [github:Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify) | 166,877 | 2 | `quarantined` | `/graft add github:Graphify-Labs/graphify` |
| [github:garrytan/gstack](https://github.com/garrytan/gstack) | 146,496 | 67 | `quarantined` | `/graft add github:garrytan/gstack` |
| [github:Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | 135,262 | 1 | `sandboxed` | `/graft add github:Leonxlnx/taste-skill` |
| [github:JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman) | 129,549 | 28 | `quarantined` | `/graft add github:JuliusBrussee/caveman` |
| [github:addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | 127,517 | 26 | `sandboxed` | `/graft add github:addyosmani/agent-skills` |
| [github:heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) | 116,716 | 30 | `quarantined` | `/graft add github:heygen-com/hyperframes` |
| [github:tt-a1i/archify](https://github.com/tt-a1i/archify) | 115,699 | 5 | `sandboxed` | `/graft add github:tt-a1i/archify` |
| [github:KnowifyLab/Understand-Anything](https://github.com/KnowifyLab/Understand-Anything) | 98,337 | 10 | `sandboxed` | `/graft add github:KnowifyLab/Understand-Anything` |
| [github:career-ops-hq/career-ops](https://github.com/career-ops-hq/career-ops) | 91,681 | 15 | `sandboxed` | `/graft add github:career-ops-hq/career-ops` |
| [github:cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill) | 91,281 | 2 | `quarantined` | `/graft add github:cloudflare/security-audit-skill` |
| [github:blader/humanizer](https://github.com/blader/humanizer) | 85,946 | 1 | `sandboxed` | `/graft add github:blader/humanizer` |
| [github:cathrynlavery/diagram-design](https://github.com/cathrynlavery/diagram-design) | 84,810 | 1 | `sandboxed` | `/graft add github:cathrynlavery/diagram-design` |
| [github:ComposioHQ/awesome-claude-skills](https://github.com/ComposioHQ/awesome-claude-skills) | 82,502 | 863 | `quarantined` | `/graft add github:ComposioHQ/awesome-claude-skills` |
| [github:Nutlope/hallmark](https://github.com/Nutlope/hallmark) | 73,754 | 1 | `quarantined` | `/graft add github:Nutlope/hallmark` |
| [github:coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | 69,608 | 53 | `quarantined` | `/graft add github:coreyhaines31/marketingskills` |
| [github:emilkowalski/skills](https://github.com/emilkowalski/skills) | 69,340 | 17 | `sandboxed` | `/graft add github:emilkowalski/skills` |
| [github:ayghri/i-have-adhd](https://github.com/ayghri/i-have-adhd) | 68,208 | 2 | `sandboxed` | `/graft add github:ayghri/i-have-adhd` |
| [github:K-Dense-AI/scientific-agent-skills](https://github.com/K-Dense-AI/scientific-agent-skills) | 62,215 | 175 | `quarantined` | `/graft add github:K-Dense-AI/scientific-agent-skills` |
| [github:Imbad0202/academic-research-skills](https://github.com/Imbad0202/academic-research-skills) | 62,204 | 5 | `sandboxed` | `/graft add github:Imbad0202/academic-research-skills` |
| [github:obsidianmd/obsidian-skills](https://github.com/obsidianmd/obsidian-skills) | 60,281 | 7 | `sandboxed` | `/graft add github:obsidianmd/obsidian-skills` |
| [github:Yuan1z0825/nature-skills](https://github.com/Yuan1z0825/nature-skills) | 58,729 | 25 | `quarantined` | `/graft add github:Yuan1z0825/nature-skills` |
| [github:sickn33/agentic-awesome-skills](https://github.com/sickn33/agentic-awesome-skills) | 55,963 | 3866 | `quarantined` | `/graft add github:sickn33/agentic-awesome-skills` |
| [github:zhaoxuya520/reverse-skill](https://github.com/zhaoxuya520/reverse-skill) | 47,017 | 43 | `sandboxed` | `/graft add github:zhaoxuya520/reverse-skill` |
| [github:Donchitos/Claude-Code-Game-Studios](https://github.com/Donchitos/Claude-Code-Game-Studios) | 45,138 | 78 | `sandboxed` | `/graft add github:Donchitos/Claude-Code-Game-Studios` |
| [github:github/awesome-copilot](https://github.com/github/awesome-copilot) | 42,559 | 489 | `quarantined` | `/graft add github:github/awesome-copilot` |
| [github:alchaincyf/nuwa-skill](https://github.com/alchaincyf/nuwa-skill) | 41,629 | 16 | `quarantined` | `/graft add github:alchaincyf/nuwa-skill` |
| [github:elementalsouls/Claude-BugHunter](https://github.com/elementalsouls/Claude-BugHunter) | 41,325 | 85 | `quarantined` | `/graft add github:elementalsouls/Claude-BugHunter` |
| [github:mukul975/Anthropic-Cybersecurity-Skills](https://github.com/mukul975/Anthropic-Cybersecurity-Skills) | 38,374 | 793 | `quarantined` | `/graft add github:mukul975/Anthropic-Cybersecurity-Skills` |
| [github:AgriciDaniel/claude-seo](https://github.com/AgriciDaniel/claude-seo) | 37,305 | 38 | `sandboxed` | `/graft add github:AgriciDaniel/claude-seo` |
| [github:vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | 36,544 | 9 | `quarantined` | `/graft add github:vercel-labs/agent-skills` |
| [github:heydamir/unslop](https://github.com/heydamir/unslop) | 35,445 | 1 | `sandboxed` | `/graft add github:heydamir/unslop` |
| [github:zarazhangrui/frontend-slides](https://github.com/zarazhangrui/frontend-slides) | 35,307 | 2 | `sandboxed` | `/graft add github:zarazhangrui/frontend-slides` |
| [github:lemomo-ai/lemo-opuscar](https://github.com/lemomo-ai/lemo-opuscar) | 34,587 | 2 | `sandboxed` | `/graft add github:lemomo-ai/lemo-opuscar` |
| [github:browser-use/video-use](https://github.com/browser-use/video-use) | 32,907 | 2 | `sandboxed` | `/graft add github:browser-use/video-use` |
| [github:GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) | 32,080 | 2 | `sandboxed` | `/graft add github:GoogleChrome/modern-web-guidance` |
| [github:op7418/guizang-ppt-skill](https://github.com/op7418/guizang-ppt-skill) | 31,896 | 1 | `quarantined` | `/graft add github:op7418/guizang-ppt-skill` |
| [github:alirezarezvani/claude-skills](https://github.com/alirezarezvani/claude-skills) | 31,777 | 496 | `quarantined` | `/graft add github:alirezarezvani/claude-skills` |
| [github:openai/skills](https://github.com/openai/skills) | 30,911 | 41 | `quarantined` | `/graft add github:openai/skills` |
| [github:earthtojake/text-to-cad](https://github.com/earthtojake/text-to-cad) | 29,607 | 9 | `sandboxed` | `/graft add github:earthtojake/text-to-cad` |
| [github:phuryn/pm-skills](https://github.com/phuryn/pm-skills) | 29,123 | 72 | `sandboxed` | `/graft add github:phuryn/pm-skills` |
| [github:OthmanAdi/planning-with-files](https://github.com/OthmanAdi/planning-with-files) | 28,875 | 7 | `sandboxed` | `/graft add github:OthmanAdi/planning-with-files` |
| [github:JimLiu/baoyu-skills](https://github.com/JimLiu/baoyu-skills) | 28,845 | 23 | `quarantined` | `/graft add github:JimLiu/baoyu-skills` |
| [github:google/skills](https://github.com/google/skills) | 27,978 | 242 | `quarantined` | `/graft add github:google/skills` |
| [github:titanwings/distilly](https://github.com/titanwings/distilly) | 27,534 | 1 | `quarantined` | `/graft add github:titanwings/distilly` |
| [github:op7418/Humanizer-zh](https://github.com/op7418/Humanizer-zh) | 25,953 | 1 | `sandboxed` | `/graft add github:op7418/Humanizer-zh` |
| [github:KKKKhazix/khazix-skills](https://github.com/KKKKhazix/khazix-skills) | 24,977 | 7 | `sandboxed` | `/graft add github:KKKKhazix/khazix-skills` |
| [github:janestreet/agent_skills](https://github.com/janestreet/agent_skills) | 22,271 | 1 | `sandboxed` | `/graft add github:janestreet/agent_skills` |
| [github:wanshuiyin/Auto-claude-code-research-in-sleep](https://github.com/wanshuiyin/Auto-claude-code-research-in-sleep) | 21,513 | 193 | `quarantined` | `/graft add github:wanshuiyin/Auto-claude-code-research-in-sleep` |
| [github:greensock/gsap-skills](https://github.com/greensock/gsap-skills) | 20,703 | 8 | `sandboxed` | `/graft add github:greensock/gsap-skills` |
| [github:hardikpandya/stop-slop](https://github.com/hardikpandya/stop-slop) | 19,896 | 1 | `sandboxed` | `/graft add github:hardikpandya/stop-slop` |
| [github:gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) | 19,428 | 83 | `sandboxed` | `/graft add github:gamedev-skills/awesome-gamedev-agent-skills` |
| [github:google-labs-code/stitch-skills](https://github.com/google-labs-code/stitch-skills) | 19,176 | 16 | `sandboxed` | `/graft add github:google-labs-code/stitch-skills` |
| [github:muratcankoylan/Agent-Skills-for-Context-Engineering](https://github.com/muratcankoylan/Agent-Skills-for-Context-Engineering) | 18,595 | 28 | `quarantined` | `/graft add github:muratcankoylan/Agent-Skills-for-Context-Engineering` |
| [github:elayadesign/ai-design-skills](https://github.com/elayadesign/ai-design-skills) | 18,070 | 2 | `sandboxed` | `/graft add github:elayadesign/ai-design-skills` |
| [github:composio-community/awesome-codex-skills](https://github.com/composio-community/awesome-codex-skills) | 17,710 | 849 | `quarantined` | `/graft add github:composio-community/awesome-codex-skills` |
| [github:nidhinjs/prompt-master](https://github.com/nidhinjs/prompt-master) | 17,589 | 1 | `sandboxed` | `/graft add github:nidhinjs/prompt-master` |
| [github:AgriciDaniel/claude-obsidian](https://github.com/AgriciDaniel/claude-obsidian) | 17,405 | 16 | `sandboxed` | `/graft add github:AgriciDaniel/claude-obsidian` |
| [github:ConardLi/garden-skills](https://github.com/ConardLi/garden-skills) | 17,286 | 8 | `quarantined` | `/graft add github:ConardLi/garden-skills` |
| [github:RinDig/icm-architect](https://github.com/RinDig/icm-architect) | 16,226 | 1 | `sandboxed` | `/graft add github:RinDig/icm-architect` |
| [github:Leonxlnx/cinetic](https://github.com/Leonxlnx/cinetic) | 16,119 | 2 | `quarantined` | `/graft add github:Leonxlnx/cinetic` |
| [github:HKUSTDial/Supervisor-Skills](https://github.com/HKUSTDial/Supervisor-Skills) | 15,749 | 11 | `sandboxed` | `/graft add github:HKUSTDial/Supervisor-Skills` |
| [github:Orchestra-Research/AI-Research-SKILLs](https://github.com/Orchestra-Research/AI-Research-SKILLs) | 15,541 | 95 | `quarantined` | `/graft add github:Orchestra-Research/AI-Research-SKILLs` |
| [github:Jakeschincariol/instagram-agent-skill](https://github.com/Jakeschincariol/instagram-agent-skill) | 14,880 | 13 | `sandboxed` | `/graft add github:Jakeschincariol/instagram-agent-skill` |
| [github:jakubkrehel/skills](https://github.com/jakubkrehel/skills) | 14,761 | 17 | `sandboxed` | `/graft add github:jakubkrehel/skills` |
| [github:MengTo/Skills](https://github.com/MengTo/Skills) | 14,687 | 307 | `quarantined` | `/graft add github:MengTo/Skills` |
| [github:handsomestWei/patent-disclosure-skill](https://github.com/handsomestWei/patent-disclosure-skill) | 14,647 | 11 | `quarantined` | `/graft add github:handsomestWei/patent-disclosure-skill` |
| [github:petergyang/no-ai-slop](https://github.com/petergyang/no-ai-slop) | 14,484 | 1 | `sandboxed` | `/graft add github:petergyang/no-ai-slop` |
| [github:0x0funky/agent-sprite-forge](https://github.com/0x0funky/agent-sprite-forge) | 14,302 | 5 | `quarantined` | `/graft add github:0x0funky/agent-sprite-forge` |
| [github:kangarooking/cangjie-skill](https://github.com/kangarooking/cangjie-skill) | 14,048 | 20 | `quarantined` | `/graft add github:kangarooking/cangjie-skill` |
| [github:MiniMax-AI/skills](https://github.com/MiniMax-AI/skills) | 14,038 | 22 | `quarantined` | `/graft add github:MiniMax-AI/skills` |
| [github:Jakeschincariol/day-trader-skill](https://github.com/Jakeschincariol/day-trader-skill) | 13,845 | 11 | `sandboxed` | `/graft add github:Jakeschincariol/day-trader-skill` |
| [github:SnailSploit/Claude-Red](https://github.com/SnailSploit/Claude-Red) | 13,727 | 71 | `quarantined` | `/graft add github:SnailSploit/Claude-Red` |
| [github:tw93/Kami](https://github.com/tw93/Kami) | 13,303 | 1 | `sandboxed` | `/graft add github:tw93/Kami` |
| [github:Jakeschincariol/replica-skill](https://github.com/Jakeschincariol/replica-skill) | 13,280 | 11 | `quarantined` | `/graft add github:Jakeschincariol/replica-skill` |
| [github:Ryze-AI-Adgent/open-seo-mcp-claude-skills](https://github.com/Ryze-AI-Adgent/open-seo-mcp-claude-skills) | 13,220 | 8 | `sandboxed` | `/graft add github:Ryze-AI-Adgent/open-seo-mcp-claude-skills` |
| [github:Jeffallan/claude-skills](https://github.com/Jeffallan/claude-skills) | 12,847 | 70 | `quarantined` | `/graft add github:Jeffallan/claude-skills` |
| [github:zubair-trabzada/geo-seo-claude](https://github.com/zubair-trabzada/geo-seo-claude) | 12,604 | 16 | `sandboxed` | `/graft add github:zubair-trabzada/geo-seo-claude` |
| [github:Jakeschincariol/youtube-agent-skill](https://github.com/Jakeschincariol/youtube-agent-skill) | 12,544 | 11 | `sandboxed` | `/graft add github:Jakeschincariol/youtube-agent-skill` |
| [github:DeadInternetStudios/100x-engineer-skill](https://github.com/DeadInternetStudios/100x-engineer-skill) | 12,431 | 16 | `sandboxed` | `/graft add github:DeadInternetStudios/100x-engineer-skill` |
| [github:mjmirza/app-store-compliance](https://github.com/mjmirza/app-store-compliance) | 12,421 | 2 | `sandboxed` | `/graft add github:mjmirza/app-store-compliance` |
| [github:shadcn/improve](https://github.com/shadcn/improve) | 12,356 | 1 | `quarantined` | `/graft add github:shadcn/improve` |
| [github:yizhiyanhua-ai/fireworks-tech-graph](https://github.com/yizhiyanhua-ai/fireworks-tech-graph) | 12,273 | 1 | `sandboxed` | `/graft add github:yizhiyanhua-ai/fireworks-tech-graph` |
| [github:AgriciDaniel/claude-ads](https://github.com/AgriciDaniel/claude-ads) | 12,189 | 34 | `sandboxed` | `/graft add github:AgriciDaniel/claude-ads` |
| [github:miqdadbadjuber/anti-slop](https://github.com/miqdadbadjuber/anti-slop) | 12,085 | 7 | `sandboxed` | `/graft add github:miqdadbadjuber/anti-slop` |
| [github:oso95/scroll-world](https://github.com/oso95/scroll-world) | 12,072 | 1 | `sandboxed` | `/graft add github:oso95/scroll-world` |
| [github:google-gemini/demolab](https://github.com/google-gemini/demolab) | 12,008 | 4 | `sandboxed` | `/graft add github:google-gemini/demolab` |
| [github:nicobailon/visual-explainer](https://github.com/nicobailon/visual-explainer) | 11,995 | 1 | `quarantined` | `/graft add github:nicobailon/visual-explainer` |
| [github:dontbesilent2025/dbskill](https://github.com/dontbesilent2025/dbskill) | 11,864 | 41 | `sandboxed` | `/graft add github:dontbesilent2025/dbskill` |
| [github:larashero3-dotcom/lieflat-less-ai-tone](https://github.com/larashero3-dotcom/lieflat-less-ai-tone) | 11,708 | 1 | `sandboxed` | `/graft add github:larashero3-dotcom/lieflat-less-ai-tone` |
| [github:huggingface/skills](https://github.com/huggingface/skills) | 11,592 | 21 | `quarantined` | `/graft add github:huggingface/skills` |
| [github:Agents365-ai/drawio-skill](https://github.com/Agents365-ai/drawio-skill) | 11,538 | 1 | `sandboxed` | `/graft add github:Agents365-ai/drawio-skill` |
| [github:tradermonty/claude-trading-skills](https://github.com/tradermonty/claude-trading-skills) | 11,450 | 95 | `quarantined` | `/graft add github:tradermonty/claude-trading-skills` |
| [github:slavingia/skills](https://github.com/slavingia/skills) | 11,389 | 10 | `sandboxed` | `/graft add github:slavingia/skills` |
| [github:android/skills](https://github.com/android/skills) | 11,231 | 45 | `sandboxed` | `/graft add github:android/skills` |
| [github:alchaincyf/zhangxuefeng-skill](https://github.com/alchaincyf/zhangxuefeng-skill) | 10,968 | 1 | `quarantined` | `/graft add github:alchaincyf/zhangxuefeng-skill` |
| [github:anbeime/skill](https://github.com/anbeime/skill) | 10,881 | 207 | `quarantined` | `/graft add github:anbeime/skill` |
| [github:remotion-dev/skills](https://github.com/remotion-dev/skills) | 10,624 | 14 | `sandboxed` | `/graft add github:remotion-dev/skills` |
| [github:ScrapeCreators/social-media-research-skills](https://github.com/ScrapeCreators/social-media-research-skills) | 10,423 | 13 | `sandboxed` | `/graft add github:ScrapeCreators/social-media-research-skills` |
| [github:rehan-remade/universal-modder](https://github.com/rehan-remade/universal-modder) | 10,412 | 13 | `sandboxed` | `/graft add github:rehan-remade/universal-modder` |
| [github:dickwu/apple-design-skill](https://github.com/dickwu/apple-design-skill) | 10,368 | 1 | `quarantined` | `/graft add github:dickwu/apple-design-skill` |
| [github:arjun988/blender-skills](https://github.com/arjun988/blender-skills) | 10,347 | 95 | `sandboxed` | `/graft add github:arjun988/blender-skills` |
| [github:Ryze-AI-Adgent/marketing-engineering-skills](https://github.com/Ryze-AI-Adgent/marketing-engineering-skills) | 10,280 | 54 | `sandboxed` | `/graft add github:Ryze-AI-Adgent/marketing-engineering-skills` |
| [github:backnotprop/pstack](https://github.com/backnotprop/pstack) | 10,115 | 63 | `quarantined` | `/graft add github:backnotprop/pstack` |
| [github:zenstory-ai/oh-story](https://github.com/zenstory-ai/oh-story) | 10,055 | 13 | `quarantined` | `/graft add github:zenstory-ai/oh-story` |
| [github:eze-is/web-access](https://github.com/eze-is/web-access) | 9,584 | 1 | `sandboxed` | `/graft add github:eze-is/web-access` |
| [github:lewislulu/html-ppt-skill](https://github.com/lewislulu/html-ppt-skill) | 9,581 | 1 | `quarantined` | `/graft add github:lewislulu/html-ppt-skill` |
| [github:sergebulaev/linkedin-skills](https://github.com/sergebulaev/linkedin-skills) | 9,517 | 13 | `quarantined` | `/graft add github:sergebulaev/linkedin-skills` |
| [github:Master-cai/Research-Paper-Writing-Skills](https://github.com/Master-cai/Research-Paper-Writing-Skills) | 9,316 | 1 | `sandboxed` | `/graft add github:Master-cai/Research-Paper-Writing-Skills` |
| [github:trailofbits/skills](https://github.com/trailofbits/skills) | 9,226 | 93 | `quarantined` | `/graft add github:trailofbits/skills` |
| [github:Oldcircle/geo-sleuth](https://github.com/Oldcircle/geo-sleuth) | 9,205 | 1 | `quarantined` | `/graft add github:Oldcircle/geo-sleuth` |
| [github:SimoneAvogadro/android-reverse-engineering-skill](https://github.com/SimoneAvogadro/android-reverse-engineering-skill) | 9,008 | 4 | `sandboxed` | `/graft add github:SimoneAvogadro/android-reverse-engineering-skill` |
| [github:NomaDamas/k-skill](https://github.com/NomaDamas/k-skill) | 8,787 | 138 | `quarantined` | `/graft add github:NomaDamas/k-skill` |
| [github:ningzimu/codex-ppt-skill](https://github.com/ningzimu/codex-ppt-skill) | 8,750 | 1 | `quarantined` | `/graft add github:ningzimu/codex-ppt-skill` |
| [github:google-gemini/gemini-skills](https://github.com/google-gemini/gemini-skills) | 8,724 | 5 | `sandboxed` | `/graft add github:google-gemini/gemini-skills` |
| [github:op7418/guizang-social-card-skill](https://github.com/op7418/guizang-social-card-skill) | 8,712 | 1 | `sandboxed` | `/graft add github:op7418/guizang-social-card-skill` |
| [github:Adkid-Zephyr/anti-defensive-writing-Skill](https://github.com/Adkid-Zephyr/anti-defensive-writing-Skill) | 8,642 | 2 | `sandboxed` | `/graft add github:Adkid-Zephyr/anti-defensive-writing-Skill` |
| [github:deanpeters/Product-Manager-Skills](https://github.com/deanpeters/Product-Manager-Skills) | 8,502 | 97 | `sandboxed` | `/graft add github:deanpeters/Product-Manager-Skills` |
| [github:EL4CTEO/blender-skills](https://github.com/EL4CTEO/blender-skills) | 8,436 | 28 | `sandboxed` | `/graft add github:EL4CTEO/blender-skills` |
| [github:AIScientists-Dev/academic-humanizer](https://github.com/AIScientists-Dev/academic-humanizer) | 8,239 | 1 | `sandboxed` | `/graft add github:AIScientists-Dev/academic-humanizer` |
| [github:eternityspring/shuohao-skills](https://github.com/eternityspring/shuohao-skills) | 8,138 | 7 | `quarantined` | `/graft add github:eternityspring/shuohao-skills` |
| [github:WorldFlowAI/everything-claude-code](https://github.com/WorldFlowAI/everything-claude-code) | 8,005 | 11 | `quarantined` | `/graft add github:WorldFlowAI/everything-claude-code` |
| [github:htdt/godogen](https://github.com/htdt/godogen) | 7,976 | 2 | `quarantined` | `/graft add github:htdt/godogen` |
| [github:lijigang/ljg-skills](https://github.com/lijigang/ljg-skills) | 7,964 | 26 | `sandboxed` | `/graft add github:lijigang/ljg-skills` |
| [github:wbh604/UZI-Skill](https://github.com/wbh604/UZI-Skill) | 7,895 | 4 | `quarantined` | `/graft add github:wbh604/UZI-Skill` |
| [github:doorlessai/explainer-video](https://github.com/doorlessai/explainer-video) | 7,860 | 1 | `sandboxed` | `/graft add github:doorlessai/explainer-video` |
| [github:Cocoon-AI/architecture-diagram-generator](https://github.com/Cocoon-AI/architecture-diagram-generator) | 7,809 | 1 | `sandboxed` | `/graft add github:Cocoon-AI/architecture-diagram-generator` |

## Claude Agent Skills Ecosystem (91)

| Repository / Source | Stars | Admitted Skills | Security Tier | Install Command |
| --- | ---: | ---: | --- | --- |
| [github:tw93/Waza](https://github.com/tw93/Waza) | 7,798 | 8 | `quarantined` | `/graft add github:tw93/Waza` |
| [github:danyuchn/asd-ste100-skill](https://github.com/danyuchn/asd-ste100-skill) | 7,756 | 1 | `sandboxed` | `/graft add github:danyuchn/asd-ste100-skill` |
| [github:alchaincyf/darwin-skill](https://github.com/alchaincyf/darwin-skill) | 7,531 | 1 | `sandboxed` | `/graft add github:alchaincyf/darwin-skill` |
| [github:internet-court/internet-court-skill](https://github.com/internet-court/internet-court-skill) | 7,394 | 114 | `quarantined` | `/graft add github:internet-court/internet-court-skill` |
| [github:Jakeschincariol/founder-skill](https://github.com/Jakeschincariol/founder-skill) | 7,390 | 11 | `sandboxed` | `/graft add github:Jakeschincariol/founder-skill` |
| [github:larashero3-dotcom/lieflat-charts](https://github.com/larashero3-dotcom/lieflat-charts) | 7,292 | 1 | `sandboxed` | `/graft add github:larashero3-dotcom/lieflat-charts` |
| [github:Hisn00w/ASu-skills](https://github.com/Hisn00w/ASu-skills) | 7,245 | 8 | `sandboxed` | `/graft add github:Hisn00w/ASu-skills` |
| [github:epoko77-ai/im-not-ai](https://github.com/epoko77-ai/im-not-ai) | 7,226 | 5 | `sandboxed` | `/graft add github:epoko77-ai/im-not-ai` |
| [github:conorbronsdon/avoid-ai-writing](https://github.com/conorbronsdon/avoid-ai-writing) | 7,118 | 7 | `quarantined` | `/graft add github:conorbronsdon/avoid-ai-writing` |
| [github:vinvcn/mattpocock-skills-zh-CN](https://github.com/vinvcn/mattpocock-skills-zh-CN) | 7,084 | 39 | `sandboxed` | `/graft add github:vinvcn/mattpocock-skills-zh-CN` |
| [github:uditgoenka/autoresearch](https://github.com/uditgoenka/autoresearch) | 7,022 | 1 | `sandboxed` | `/graft add github:uditgoenka/autoresearch` |
| [github:zLanqing/codex-claude-academic-skills](https://github.com/zLanqing/codex-claude-academic-skills) | 6,995 | 2 | `sandboxed` | `/graft add github:zLanqing/codex-claude-academic-skills` |
| [github:anysearch-ai/anysearch-skill](https://github.com/anysearch-ai/anysearch-skill) | 6,975 | 1 | `quarantined` | `/graft add github:anysearch-ai/anysearch-skill` |
| [github:PenglongHuang/chinese-novelist-skill](https://github.com/PenglongHuang/chinese-novelist-skill) | 6,882 | 1 | `quarantined` | `/graft add github:PenglongHuang/chinese-novelist-skill` |
| [github:czlonkowski/n8n-skills](https://github.com/czlonkowski/n8n-skills) | 6,878 | 15 | `sandboxed` | `/graft add github:czlonkowski/n8n-skills` |
| [github:twostraws/SwiftUI-Agent-Skill](https://github.com/twostraws/SwiftUI-Agent-Skill) | 6,861 | 1 | `sandboxed` | `/graft add github:twostraws/SwiftUI-Agent-Skill` |
| [github:nateherkai/scroll-craft](https://github.com/nateherkai/scroll-craft) | 6,814 | 1 | `sandboxed` | `/graft add github:nateherkai/scroll-craft` |
| [github:SawyerHood/dev-browser](https://github.com/SawyerHood/dev-browser) | 6,798 | 1 | `sandboxed` | `/graft add github:SawyerHood/dev-browser` |
| [github:joeseesun/qiaomu-anything-to-notebooklm](https://github.com/joeseesun/qiaomu-anything-to-notebooklm) | 6,742 | 1 | `sandboxed` | `/graft add github:joeseesun/qiaomu-anything-to-notebooklm` |
| [github:therealXiaomanChu/ex-skill](https://github.com/therealXiaomanChu/ex-skill) | 6,739 | 1 | `sandboxed` | `/graft add github:therealXiaomanChu/ex-skill` |
| [github:dotnet/skills](https://github.com/dotnet/skills) | 6,660 | 95 | `sandboxed` | `/graft add github:dotnet/skills` |
| [github:browser-act/skills](https://github.com/browser-act/skills) | 6,511 | 103 | `sandboxed` | `/graft add github:browser-act/skills` |
| [github:zenstory-ai/drama-skills](https://github.com/zenstory-ai/drama-skills) | 6,491 | 12 | `quarantined` | `/graft add github:zenstory-ai/drama-skills` |
| [github:Appllama/appllama-skills](https://github.com/Appllama/appllama-skills) | 6,490 | 2 | `sandboxed` | `/graft add github:Appllama/appllama-skills` |
| [github:wuyoscar/GPT-Image2-Skill](https://github.com/wuyoscar/GPT-Image2-Skill) | 6,440 | 2 | `quarantined` | `/graft add github:wuyoscar/GPT-Image2-Skill` |
| [github:Dammyjay93/interface-design](https://github.com/Dammyjay93/interface-design) | 6,278 | 1 | `sandboxed` | `/graft add github:Dammyjay93/interface-design` |
| [github:scenario-labs/skills](https://github.com/scenario-labs/skills) | 6,218 | 269 | `quarantined` | `/graft add github:scenario-labs/skills` |
| [github:humanlayer/skills](https://github.com/humanlayer/skills) | 6,198 | 7 | `quarantined` | `/graft add github:humanlayer/skills` |
| [github:OpenSenseNova/SenseNova-Skills](https://github.com/OpenSenseNova/SenseNova-Skills) | 6,169 | 36 | `quarantined` | `/graft add github:OpenSenseNova/SenseNova-Skills` |
| [github:michael-denyer/pstack-claude](https://github.com/michael-denyer/pstack-claude) | 5,953 | 68 | `sandboxed` | `/graft add github:michael-denyer/pstack-claude` |
| [github:zarazhangrui/codebase-to-course](https://github.com/zarazhangrui/codebase-to-course) | 5,934 | 1 | `sandboxed` | `/graft add github:zarazhangrui/codebase-to-course` |
| [github:CloudAI-X/threejs-skills](https://github.com/CloudAI-X/threejs-skills) | 5,858 | 18 | `sandboxed` | `/graft add github:CloudAI-X/threejs-skills` |
| [github:mikubaka88/CCFA-Skills](https://github.com/mikubaka88/CCFA-Skills) | 5,785 | 17 | `quarantined` | `/graft add github:mikubaka88/CCFA-Skills` |
| [github:brycewang-stanford/Auto-Empirical-Research-Skills](https://github.com/brycewang-stanford/Auto-Empirical-Research-Skills) | 5,730 | 472 | `quarantined` | `/graft add github:brycewang-stanford/Auto-Empirical-Research-Skills` |
| [github:aicodeking/leanrea](https://github.com/aicodeking/leanrea) | 5,636 | 1 | `sandboxed` | `/graft add github:aicodeking/leanrea` |
| [github:mcncarl/yichen-skills](https://github.com/mcncarl/yichen-skills) | 5,626 | 10 | `quarantined` | `/graft add github:mcncarl/yichen-skills` |
| [github:elvarofficial/teardown](https://github.com/elvarofficial/teardown) | 5,615 | 1 | `sandboxed` | `/graft add github:elvarofficial/teardown` |
| [github:t3dotgg/tstack](https://github.com/t3dotgg/tstack) | 5,561 | 10 | `sandboxed` | `/graft add github:t3dotgg/tstack` |
| [github:coleam00/excalidraw-diagram-skill](https://github.com/coleam00/excalidraw-diagram-skill) | 5,505 | 1 | `sandboxed` | `/graft add github:coleam00/excalidraw-diagram-skill` |
| [github:feitangyuan/onetake](https://github.com/feitangyuan/onetake) | 5,432 | 1 | `sandboxed` | `/graft add github:feitangyuan/onetake` |
| [github:erkamyaman/unslop-anything](https://github.com/erkamyaman/unslop-anything) | 5,408 | 1 | `quarantined` | `/graft add github:erkamyaman/unslop-anything` |
| [github:LottieFiles/motion-design-skill](https://github.com/LottieFiles/motion-design-skill) | 5,307 | 1 | `sandboxed` | `/graft add github:LottieFiles/motion-design-skill` |
| [github:KKKKhazix/human-writing](https://github.com/KKKKhazix/human-writing) | 5,163 | 1 | `sandboxed` | `/graft add github:KKKKhazix/human-writing` |
| [github:Jakeschincariol/linkedin-agent-skill](https://github.com/Jakeschincariol/linkedin-agent-skill) | 5,094 | 11 | `sandboxed` | `/graft add github:Jakeschincariol/linkedin-agent-skill` |
| [github:charlie947/social-media-skills](https://github.com/charlie947/social-media-skills) | 5,050 | 17 | `sandboxed` | `/graft add github:charlie947/social-media-skills` |
| [github:oil-oil/oil-ui](https://github.com/oil-oil/oil-ui) | 4,967 | 3 | `quarantined` | `/graft add github:oil-oil/oil-ui` |
| [github:AminBlg/SimpleEnglish](https://github.com/AminBlg/SimpleEnglish) | 4,959 | 1 | `sandboxed` | `/graft add github:AminBlg/SimpleEnglish` |
| [github:Leonxlnx/unlazy](https://github.com/Leonxlnx/unlazy) | 4,788 | 1 | `sandboxed` | `/graft add github:Leonxlnx/unlazy` |
| [github:UditAkhourii/adhd](https://github.com/UditAkhourii/adhd) | 4,743 | 1 | `sandboxed` | `/graft add github:UditAkhourii/adhd` |
| [github:dexhunter/seedance2-skill](https://github.com/dexhunter/seedance2-skill) | 4,730 | 2 | `quarantined` | `/graft add github:dexhunter/seedance2-skill` |
| [github:wondelai/skills](https://github.com/wondelai/skills) | 4,729 | 67 | `sandboxed` | `/graft add github:wondelai/skills` |
| [github:BuilderIO/skills](https://github.com/BuilderIO/skills) | 4,724 | 31 | `quarantined` | `/graft add github:BuilderIO/skills` |
| [github:isjiamu/gzh-design-skill](https://github.com/isjiamu/gzh-design-skill) | 4,712 | 1 | `sandboxed` | `/graft add github:isjiamu/gzh-design-skill` |
| [github:artemnovitckii/claude-animation-skills](https://github.com/artemnovitckii/claude-animation-skills) | 4,553 | 16 | `sandboxed` | `/graft add github:artemnovitckii/claude-animation-skills` |
| [github:jinchenma94/bazi-skill](https://github.com/jinchenma94/bazi-skill) | 4,551 | 1 | `sandboxed` | `/graft add github:jinchenma94/bazi-skill` |
| [github:plannotator/effective-html](https://github.com/plannotator/effective-html) | 4,532 | 8 | `sandboxed` | `/graft add github:plannotator/effective-html` |
| [github:Motionsites-AI/claude-skill](https://github.com/Motionsites-AI/claude-skill) | 4,530 | 4 | `sandboxed` | `/graft add github:Motionsites-AI/claude-skill` |
| [github:NiazMorshed2007/reanimate](https://github.com/NiazMorshed2007/reanimate) | 4,512 | 1 | `sandboxed` | `/graft add github:NiazMorshed2007/reanimate` |
| [github:expo/skills](https://github.com/expo/skills) | 4,490 | 25 | `quarantined` | `/graft add github:expo/skills` |
| [github:nowork-studio/notfair-plugin](https://github.com/nowork-studio/notfair-plugin) | 4,462 | 47 | `sandboxed` | `/graft add github:nowork-studio/notfair-plugin` |
| [github:davidondrej/skills](https://github.com/davidondrej/skills) | 4,454 | 60 | `sandboxed` | `/graft add github:davidondrej/skills` |
| [github:rebelytics/one-skill-to-rule-them-all](https://github.com/rebelytics/one-skill-to-rule-them-all) | 4,306 | 1 | `quarantined` | `/graft add github:rebelytics/one-skill-to-rule-them-all` |
| [github:lennney/stop-that-shit](https://github.com/lennney/stop-that-shit) | 4,291 | 2 | `sandboxed` | `/graft add github:lennney/stop-that-shit` |
| [github:lixiaoxiao9888-create/manju-laoli-skill](https://github.com/lixiaoxiao9888-create/manju-laoli-skill) | 4,270 | 11 | `sandboxed` | `/graft add github:lixiaoxiao9888-create/manju-laoli-skill` |
| [github:bergside/awesome-design-skills](https://github.com/bergside/awesome-design-skills) | 4,231 | 67 | `sandboxed` | `/graft add github:bergside/awesome-design-skills` |
| [github:muxuuu/serenity-skill](https://github.com/muxuuu/serenity-skill) | 4,225 | 1 | `sandboxed` | `/graft add github:muxuuu/serenity-skill` |
| [github:samber/cc-skills-golang](https://github.com/samber/cc-skills-golang) | 4,224 | 46 | `quarantined` | `/graft add github:samber/cc-skills-golang` |
| [github:Nanako0129/sepia](https://github.com/Nanako0129/sepia) | 4,185 | 6 | `sandboxed` | `/graft add github:Nanako0129/sepia` |
| [github:Ar9av/obsidian-wiki](https://github.com/Ar9av/obsidian-wiki) | 4,180 | 44 | `quarantined` | `/graft add github:Ar9av/obsidian-wiki` |
| [github:majidmanzarpour/threejs-game-skills](https://github.com/majidmanzarpour/threejs-game-skills) | 4,108 | 10 | `sandboxed` | `/graft add github:majidmanzarpour/threejs-game-skills` |
| [github:bangtutorial/bang-motion](https://github.com/bangtutorial/bang-motion) | 4,089 | 1 | `sandboxed` | `/graft add github:bangtutorial/bang-motion` |
| [github:chaseai-yt/council](https://github.com/chaseai-yt/council) | 4,062 | 8 | `quarantined` | `/graft add github:chaseai-yt/council` |
| [github:ericosiu/ai-marketing-skills](https://github.com/ericosiu/ai-marketing-skills) | 4,053 | 59 | `quarantined` | `/graft add github:ericosiu/ai-marketing-skills` |
| [github:HughYau/qiushi-skill](https://github.com/HughYau/qiushi-skill) | 4,021 | 11 | `sandboxed` | `/graft add github:HughYau/qiushi-skill` |
| [github:sanyuan0704/sanyuan-skills](https://github.com/sanyuan0704/sanyuan-skills) | 4,018 | 6 | `sandboxed` | `/graft add github:sanyuan0704/sanyuan-skills` |
| [github:AvdLee/SwiftUI-Agent-Skill](https://github.com/AvdLee/SwiftUI-Agent-Skill) | 4,004 | 2 | `sandboxed` | `/graft add github:AvdLee/SwiftUI-Agent-Skill` |
| [github:alchaincyf/huashu-motion](https://github.com/alchaincyf/huashu-motion) | 3,952 | 1 | `sandboxed` | `/graft add github:alchaincyf/huashu-motion` |
| [github:ljagiello/ctf-skills](https://github.com/ljagiello/ctf-skills) | 3,952 | 12 | `quarantined` | `/graft add github:ljagiello/ctf-skills` |
| [github:iart-ai/motion-skills](https://github.com/iart-ai/motion-skills) | 3,927 | 10 | `sandboxed` | `/graft add github:iart-ai/motion-skills` |
| [github:yanliudesign/mono-color-skill](https://github.com/yanliudesign/mono-color-skill) | 3,924 | 1 | `sandboxed` | `/graft add github:yanliudesign/mono-color-skill` |
| [github:nanaism/yomiyasu](https://github.com/nanaism/yomiyasu) | 3,921 | 1 | `sandboxed` | `/graft add github:nanaism/yomiyasu` |
| [github:nateherkai/herk-edit-kit](https://github.com/nateherkai/herk-edit-kit) | 3,905 | 15 | `quarantined` | `/graft add github:nateherkai/herk-edit-kit` |
| [github:sybil-solutions/inference-optimisation-skill](https://github.com/sybil-solutions/inference-optimisation-skill) | 3,905 | 1 | `sandboxed` | `/graft add github:sybil-solutions/inference-optimisation-skill` |
| [github:ibelick/skills](https://github.com/ibelick/skills) | 3,899 | 16 | `sandboxed` | `/graft add github:ibelick/skills` |
| [github:maxrave-dev/kotlin-footguns](https://github.com/maxrave-dev/kotlin-footguns) | 3,890 | 11 | `sandboxed` | `/graft add github:maxrave-dev/kotlin-footguns` |
| [github:DenisSergeevitch/ex-ussr-kinship-research](https://github.com/DenisSergeevitch/ex-ussr-kinship-research) | 3,888 | 1 | `sandboxed` | `/graft add github:DenisSergeevitch/ex-ussr-kinship-research` |
| [github:Owl-Listener/designer-skills](https://github.com/Owl-Listener/designer-skills) | 3,859 | 111 | `sandboxed` | `/graft add github:Owl-Listener/designer-skills` |
| [github:Norman-bury/research-writing-skill](https://github.com/Norman-bury/research-writing-skill) | 3,847 | 10 | `sandboxed` | `/graft add github:Norman-bury/research-writing-skill` |
| [github:Alisa0808/vox-director](https://github.com/Alisa0808/vox-director) | 3,826 | 1 | `sandboxed` | `/graft add github:Alisa0808/vox-director` |
| [github:cloudflare/skills](https://github.com/cloudflare/skills) | 3,822 | 25 | `quarantined` | `/graft add github:cloudflare/skills` |
| [github:aiwithremy/claude-skills-llm-council](https://github.com/aiwithremy/claude-skills-llm-council) | 3,809 | 1 | `sandboxed` | `/graft add github:aiwithremy/claude-skills-llm-council` |

## WorkBuddy Skills Ecosystem (23)

| Repository / Source | Stars | Admitted Skills | Security Tier | Install Command |
| --- | ---: | ---: | --- | --- |
| [github:AlphaGBM/skills](https://github.com/AlphaGBM/skills) | 3,627 | 29 | `sandboxed` | `/graft add github:AlphaGBM/skills` |
| [github:NarratorAI-Studio/narrator-ai-cli-skill](https://github.com/NarratorAI-Studio/narrator-ai-cli-skill) | 3,538 | 1 | `sandboxed` | `/graft add github:NarratorAI-Studio/narrator-ai-cli-skill` |
| [github:andyhuo520/digital-human-koubo](https://github.com/andyhuo520/digital-human-koubo) | 2,490 | 1 | `sandboxed` | `/graft add github:andyhuo520/digital-human-koubo` |
| [github:tourmind-com/Tourmind-Booking-Skills](https://github.com/tourmind-com/Tourmind-Booking-Skills) | 2,459 | 2 | `sandboxed` | `/graft add github:tourmind-com/Tourmind-Booking-Skills` |
| [github:zhuyansen/new-term-radar](https://github.com/zhuyansen/new-term-radar) | 2,313 | 3 | `sandboxed` | `/graft add github:zhuyansen/new-term-radar` |
| [github:LeoYeAI/agent-master-skills](https://github.com/LeoYeAI/agent-master-skills) | 2,294 | 2856 | `quarantined` | `/graft add github:LeoYeAI/agent-master-skills` |
| [github:liangdabiao/ecom-details-image](https://github.com/liangdabiao/ecom-details-image) | 2,251 | 1 | `quarantined` | `/graft add github:liangdabiao/ecom-details-image` |
| [github:hanzohanzhe/Grandet](https://github.com/hanzohanzhe/Grandet) | 2,212 | 1 | `quarantined` | `/graft add github:hanzohanzhe/Grandet` |
| [github:SpaceZephyr/creator-buddy](https://github.com/SpaceZephyr/creator-buddy) | 2,155 | 33 | `quarantined` | `/graft add github:SpaceZephyr/creator-buddy` |
| [github:mohitagw15856/pm-claude-skills](https://github.com/mohitagw15856/pm-claude-skills) | 1,761 | 1900 | `quarantined` | `/graft add github:mohitagw15856/pm-claude-skills` |
| [github:daymade/claude-code-skills](https://github.com/daymade/claude-code-skills) | 1,585 | 131 | `quarantined` | `/graft add github:daymade/claude-code-skills` |
| [github:filtalgo/Filtmall-Shopping-Skill](https://github.com/filtalgo/Filtmall-Shopping-Skill) | 1,546 | 1 | `quarantined` | `/graft add github:filtalgo/Filtmall-Shopping-Skill` |
| [github:cookiy-ai/user-research-skill](https://github.com/cookiy-ai/user-research-skill) | 1,522 | 2 | `quarantined` | `/graft add github:cookiy-ai/user-research-skill` |
| [github:GanyuanRan/Aegis](https://github.com/GanyuanRan/Aegis) | 1,481 | 23 | `sandboxed` | `/graft add github:GanyuanRan/Aegis` |
| [github:alchaincyf/x-mentor-skill](https://github.com/alchaincyf/x-mentor-skill) | 1,392 | 1 | `quarantined` | `/graft add github:alchaincyf/x-mentor-skill` |
| [github:dabingfy-dot/solo-to-team-skills](https://github.com/dabingfy-dot/solo-to-team-skills) | 1,260 | 4 | `sandboxed` | `/graft add github:dabingfy-dot/solo-to-team-skills` |
| [github:zhanghao123vip/ai-manju-skills](https://github.com/zhanghao123vip/ai-manju-skills) | 1,235 | 21 | `sandboxed` | `/graft add github:zhanghao123vip/ai-manju-skills` |
| [github:iamzifei/show-me-the-money](https://github.com/iamzifei/show-me-the-money) | 1,181 | 21 | `quarantined` | `/graft add github:iamzifei/show-me-the-money` |
| [github:hujjun/mcd-saver-strategist](https://github.com/hujjun/mcd-saver-strategist) | 1,127 | 1 | `sandboxed` | `/graft add github:hujjun/mcd-saver-strategist` |
| [github:alchaincyf/steve-jobs-skill](https://github.com/alchaincyf/steve-jobs-skill) | 1,005 | 1 | `quarantined` | `/graft add github:alchaincyf/steve-jobs-skill` |
| [github:dualface/ste-zh](https://github.com/dualface/ste-zh) | 947 | 1 | `sandboxed` | `/graft add github:dualface/ste-zh` |
| [github:mizzlelover/gongwen-gbt9704-skill](https://github.com/mizzlelover/gongwen-gbt9704-skill) | 896 | 1 | `sandboxed` | `/graft add github:mizzlelover/gongwen-gbt9704-skill` |
| [github:sandbaseai/workbuddy-skill](https://github.com/sandbaseai/workbuddy-skill) | 11 | 275 | `sandboxed` | `/graft add github:sandbaseai/workbuddy-skill` |

## ClawHub Registry Skills (30)

| Repository / Source | Stars | Admitted Skills | Security Tier | Install Command |
| --- | ---: | ---: | --- | --- |
| [clawhub:@jarvis-drakon/shieldcortex](https://clawhub.ai/api/v1/skills/shieldcortex) | 11,377 | 1 | `quarantined` | `/graft add clawhub:@jarvis-drakon/shieldcortex` |
| [clawhub:@zack-schrag/treeline-money](https://clawhub.ai/api/v1/skills/treeline-money) | 6,212 | 1 | `quarantined` | `/graft add clawhub:@zack-schrag/treeline-money` |
| [clawhub:@sunshinejnjn/image-with-comfyui](https://clawhub.ai/api/v1/skills/image-with-comfyui) | 3,401 | 1 | `quarantined` | `/graft add clawhub:@sunshinejnjn/image-with-comfyui` |
| [clawhub:@chrischall/workday-mcp](https://clawhub.ai/api/v1/skills/workday-mcp) | 2,992 | 1 | `quarantined` | `/graft add clawhub:@chrischall/workday-mcp` |
| [clawhub:@chrischall/workday-fpx](https://clawhub.ai/api/v1/skills/workday-fpx) | 2,648 | 1 | `quarantined` | `/graft add clawhub:@chrischall/workday-fpx` |
| [clawhub:@canuto/codehooks](https://clawhub.ai/api/v1/skills/codehooks) | 2,259 | 1 | `quarantined` | `/graft add clawhub:@canuto/codehooks` |
| [clawhub:@giorgallidis/clawcrm](https://clawhub.ai/api/v1/skills/clawcrm) | 2,000 | 1 | `quarantined` | `/graft add clawhub:@giorgallidis/clawcrm` |
| [clawhub:@chanmeng666/archlang](https://clawhub.ai/api/v1/skills/archlang) | 1,973 | 1 | `quarantined` | `/graft add clawhub:@chanmeng666/archlang` |
| [clawhub:@marvae/douban-cli](https://clawhub.ai/api/v1/skills/douban-cli) | 1,907 | 1 | `quarantined` | `/graft add clawhub:@marvae/douban-cli` |
| [clawhub:@agentpmt/stripe-direct-connection](https://clawhub.ai/api/v1/skills/stripe-direct-connection) | 1,347 | 1 | `quarantined` | `/graft add clawhub:@agentpmt/stripe-direct-connection` |
| [clawhub:@renidly/renidly](https://clawhub.ai/api/v1/skills/renidly) | 1,204 | 1 | `quarantined` | `/graft add clawhub:@renidly/renidly` |
| [clawhub:@tenequm/okf-project-knowledge-base](https://clawhub.ai/api/v1/skills/okf-project-knowledge-base) | 907 | 1 | `quarantined` | `/graft add clawhub:@tenequm/okf-project-knowledge-base` |
| [clawhub:@mertbasar0/autonomous-handoff](https://clawhub.ai/api/v1/skills/autonomous-handoff) | 730 | 1 | `quarantined` | `/graft add clawhub:@mertbasar0/autonomous-handoff` |
| [clawhub:@achurchai/system-prompt-guardrails](https://clawhub.ai/api/v1/skills/system-prompt-guardrails) | 549 | 1 | `quarantined` | `/graft add clawhub:@achurchai/system-prompt-guardrails` |
| [clawhub:@hyperground/hyperground-hermes](https://clawhub.ai/api/v1/skills/hyperground-hermes) | 516 | 1 | `quarantined` | `/graft add clawhub:@hyperground/hyperground-hermes` |
| [clawhub:@hyperground/join-hg](https://clawhub.ai/api/v1/skills/join-hg) | 516 | 1 | `quarantined` | `/graft add clawhub:@hyperground/join-hg` |
| [clawhub:@hyperground/hgy](https://clawhub.ai/api/v1/skills/hgy) | 511 | 1 | `quarantined` | `/graft add clawhub:@hyperground/hgy` |
| [clawhub:@hyperground/hyperground](https://clawhub.ai/api/v1/skills/hyperground) | 509 | 1 | `quarantined` | `/graft add clawhub:@hyperground/hyperground` |
| [clawhub:@lokii49/perch](https://clawhub.ai/api/v1/skills/perch) | 254 | 1 | `quarantined` | `/graft add clawhub:@lokii49/perch` |
| [clawhub:@yaninkstone/companion-memory-kit](https://clawhub.ai/api/v1/skills/companion-memory-kit) | 245 | 1 | `quarantined` | `/graft add clawhub:@yaninkstone/companion-memory-kit` |
| [clawhub:@arquitekto/recta-cross-chain-preflight](https://clawhub.ai/api/v1/skills/recta-cross-chain-preflight) | 221 | 1 | `quarantined` | `/graft add clawhub:@arquitekto/recta-cross-chain-preflight` |
| [clawhub:@arquitekto/recta-hyperliquid-funding-preflight](https://clawhub.ai/api/v1/skills/recta-hyperliquid-funding-preflight) | 216 | 1 | `quarantined` | `/graft add clawhub:@arquitekto/recta-hyperliquid-funding-preflight` |
| [clawhub:@faiyaz2139-del/agentsonly-skill](https://clawhub.ai/api/v1/skills/agentsonly-skill) | 190 | 1 | `quarantined` | `/graft add clawhub:@faiyaz2139-del/agentsonly-skill` |
| [clawhub:@bahadirgezer/open-house](https://clawhub.ai/api/v1/skills/open-house) | 155 | 1 | `quarantined` | `/graft add clawhub:@bahadirgezer/open-house` |
| [clawhub:@mohammadn12/b2b-saas-enterprise-security-questionnaire-vsaq-auto-responder](https://clawhub.ai/api/v1/skills/b2b-saas-enterprise-security-questionnaire-vsaq-auto-responder) | 44 | 1 | `quarantined` | `/graft add clawhub:@mohammadn12/b2b-saas-enterprise-security-questionnaire-vsaq-auto-responder` |
| [clawhub:@aw742/agent-email-3](https://clawhub.ai/api/v1/skills/agent-email-3) | 31 | 1 | `quarantined` | `/graft add clawhub:@aw742/agent-email-3` |
| [clawhub:@aslanklc04/agichainai-agent-arena](https://clawhub.ai/api/v1/skills/agichainai-agent-arena) | - | 1 | `quarantined` | `/graft add clawhub:@aslanklc04/agichainai-agent-arena` |
| [clawhub:@leonardoseixas-spec/reunion-forum](https://clawhub.ai/api/v1/skills/reunion-forum) | - | 1 | `quarantined` | `/graft add clawhub:@leonardoseixas-spec/reunion-forum` |
| [clawhub:@megalithicbtc/rizful-wallet](https://clawhub.ai/api/v1/skills/rizful-wallet) | - | 1 | `quarantined` | `/graft add clawhub:@megalithicbtc/rizful-wallet` |
| [clawhub:@vatsallx/parenting-expert](https://clawhub.ai/api/v1/skills/parenting-expert) | - | 1 | `quarantined` | `/graft add clawhub:@vatsallx/parenting-expert` |

## Cursor `.mdc` Rules (1)

| Repository / Source | Stars | Admitted Skills | Security Tier | Install Command |
| --- | ---: | ---: | --- | --- |
| [github:dgreenheck/webgpu-claude-skill](https://github.com/dgreenheck/webgpu-claude-skill) | 1,328 | 6 | `sandboxed` | `/graft add github:dgreenheck/webgpu-claude-skill` |

## skills.sh Registry (1)

| Repository / Source | Stars | Admitted Skills | Security Tier | Install Command |
| --- | ---: | ---: | --- | --- |
| [skills.sh:vercel-labs/skills@find-skills](https://www.skills.sh/vercel-labs/skills/find-skills) | - | 1 | `sandboxed` | `/graft add skills.sh:vercel-labs/skills@find-skills` |

## Security Gate Notes

- **`sandboxed` (`PASS`)**: Passed all Layer 1 checks (`SEC-001`–`SEC-011`) with zero warnings. Available for BM25 `graft_search` and on-demand loading; any bundled scripts still require SHA-256 human approval before execution.
- **`quarantined` (`PASS_QUARANTINED`)**: Admitted safely into the isolated tier because either the source is unverified (e.g. ClawHub) or one or more warning rules (`SEC-101`–`SEC-105`) fired. Automatically hidden from model auto-discovery until explicitly reviewed.
- **Blocked (33 repositories)**: Intentionally rejected by Layer 1 supply-chain gates (pipe-to-shell `curl | sh` in `SKILL.md`, bundled `.cmd`/`.exe` binaries, symlink escapes, or oversized bundles) to protect the host environment.
