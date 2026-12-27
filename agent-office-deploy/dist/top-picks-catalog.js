// Editorial lists and dated Canadian store charts. No installs or scheduled actions.
window.officePicks = (() => {
  const items = {
    "claude": [
      ["Frontend Design","Design","Build a dashboard layout with deliberate typography, spacing and interaction states.","https://github.com/anthropics/claude-plugins-official/tree/main/plugins/frontend-design"],
      ["Feature Dev","Development","Explore a repository and plan the architecture before implementing a feature.","https://github.com/anthropics/claude-plugins-official/tree/main/plugins/feature-dev"],
      ["PR Review Toolkit","Review","Review pull requests for error handling, tests and type design.","https://github.com/anthropics/claude-plugins-official/tree/main/plugins/pr-review-toolkit"],
      ["CLAUDE.md Management","Instructions","Keep repository instructions accurate as your project changes.","https://github.com/anthropics/claude-plugins-official/tree/main/plugins/claude-md-management"],
      ["Code Simplifier","Refactoring","Make recently changed code easier to maintain while preserving behaviour.","https://github.com/anthropics/claude-plugins-official/tree/main/plugins/code-simplifier"],
      ["Commit Commands","Git","Prepare commits and pull requests from your working changes.","https://github.com/anthropics/claude-plugins-official/tree/main/plugins/commit-commands"],
      ["Plugin Dev","Extensions","Create Claude Code plugins with agents, commands and integrations.","https://github.com/anthropics/claude-plugins-official/tree/main/plugins/plugin-dev"],
      ["Hookify","Automation","Turn recurring workflow mistakes into reusable guardrails.","https://github.com/anthropics/claude-plugins-official/tree/main/plugins/hookify"],
      ["Claude Code Setup","Setup","Identify useful hooks, skills and integrations for a repository.","https://github.com/anthropics/claude-plugins-official/tree/main/plugins/claude-code-setup"],
      ["Agent SDK Dev","Agents","Build applications with the Claude Agent SDK.","https://github.com/anthropics/claude-plugins-official/tree/main/plugins/agent-sdk-dev"]
    ],
    "codex": [
      ["GitHub","Repositories","Inspect changes, review pull requests and investigate CI failures.","https://github.com/openai/plugins/tree/main/plugins/github"],
      ["Build Web Apps","Development","Create and test web interfaces and application components.","https://github.com/openai/plugins/tree/main/plugins/build-web-apps"],
      ["Build Web Data Visualization","Charts","Design and test interactive charts for your market dashboards.","https://github.com/openai/plugins/tree/main/plugins/build-web-data-visualization"],
      ["Supabase","Data","Work with project schemas, SQL and backend configuration.","https://github.com/openai/plugins/tree/main/plugins/supabase"],
      ["Figma","Design","Translate design components into working interfaces.","https://github.com/openai/plugins/tree/main/plugins/figma"],
      ["Remotion","Video","Build motion graphics, captions and video compositions in code.","https://github.com/openai/plugins/tree/main/plugins/remotion"],
      ["OpenAI Developers","APIs","Develop API integrations, agents and ChatGPT apps.","https://github.com/openai/plugins/tree/main/plugins/openai-developers"],
      ["Sentry","Monitoring","Review recent errors and trace production issues.","https://github.com/openai/plugins/tree/main/plugins/sentry"],
      ["Build iOS Apps","Mobile","Work with SwiftUI and App Intents for iPhone workflows.","https://github.com/openai/plugins/tree/main/plugins/build-ios-apps"],
      ["Google Drive","Documents","Work with Drive files, Docs, Sheets and Slides.","https://github.com/openai/plugins/tree/main/plugins/google-drive"]
    ],
    "ios": [
      ["Netflix Game Controller","Games","Use your iPhone as a controller for compatible Netflix games.","https://apps.apple.com/ca/app/netflix-game-controller/id6447582581"],
      ["Muse from Meta","AI","Work with a personal AI assistant.","https://apps.apple.com/ca/app/muse-from-meta/id6760173601"],
      ["Aura Frames","Photos","Send pictures to a connected Aura digital frame.","https://apps.apple.com/ca/app/aura-frames/id990062908"],
      ["frenzy","Social","Share photos and scrapbook updates with friends.","https://apps.apple.com/ca/app/frenzy-friends-only/id6753807741"],
      ["Frameo","Photos","Send photos to a compatible digital frame.","https://apps.apple.com/ca/app/frameo/id1179744119"],
      ["Claude by Anthropic","AI","Draft text, discuss documents and ask coding questions.","https://apps.apple.com/ca/app/claude-by-anthropic/id6473753684"],
      ["ChatGPT","AI","Research, write and use voice conversations.","https://apps.apple.com/ca/app/chatgpt/id6448311069"],
      ["Amazon Alexa","Smart home","Manage Alexa devices and routines.","https://apps.apple.com/ca/app/amazon-alexa/id944011620"],
      ["Crave","Streaming","Watch films and series from the Crave catalogue.","https://apps.apple.com/ca/app/crave/id942568279"],
      ["Amazon","Shopping","Browse products and track deliveries.","https://apps.apple.com/ca/app/amazon/id297606951"],
      ["OLG Lottery & Online Casino","Ontario only","Ontario gambling service for eligible adults.","https://apps.apple.com/ca/app/olg-lottery-online-casino/id1237674663"],
      ["Garmin Connect","Fitness","Review activities and data from Garmin devices.","https://apps.apple.com/ca/app/garmin-connect/id583446403"],
      ["Cineplex Entertainment","Movies","Check local showtimes and movie listings.","https://apps.apple.com/ca/app/cineplex-entertainment/id404011384"],
      ["Shop","Shopping","Track parcels and store orders.","https://apps.apple.com/ca/app/shop-track-pay-discover/id1223471316"],
      ["CapCut","Video","Edit short videos, captions and transitions.","https://apps.apple.com/ca/app/capcut-video-photo-editor/id1500855883"],
      ["Google Gemini","AI","Ask questions and work with Google’s AI assistant.","https://apps.apple.com/ca/app/google-gemini/id6477489729"],
      ["DramaBox","Streaming","Watch short episodic dramas.","https://apps.apple.com/ca/app/dramabox-stream-drama-shorts/id6445905219"],
      ["tonies","Audio","Manage Toniebox content and settings.","https://apps.apple.com/ca/app/tonies/id1504496868"],
      ["Sony Sound Connect","Audio","Configure compatible Sony headphones.","https://apps.apple.com/ca/app/sony-sound-connect/id1168502924"],
      ["BlinkDrama","Streaming","Browse short drama episodes.","https://apps.apple.com/ca/app/blinkdrama-hd-short-dramas/id6768593043"]
    ],
    "windows": [
      ["ChatGPT","AI","Use ChatGPT on your Windows desktop.","https://apps.microsoft.com/detail/9plm9xgg6vks?gl=CA&hl=en-CA"],
      ["WhatsApp","Messaging","Read chats and make calls from your computer.","https://apps.microsoft.com/detail/9nksqgp7f2nh?gl=CA&hl=en-CA"],
      ["Spotify","Audio","Stream music and podcasts.","https://apps.microsoft.com/detail/9ncbcszsjrsb?gl=CA&hl=en-CA"],
      ["Muse from Meta","AI","Work with a personal AI assistant on desktop.","https://apps.microsoft.com/detail/9ppfk9b2fp5m?gl=CA&hl=en-CA"],
      ["Adobe Acrobat Reader DC","PDF","Read and annotate PDFs.","https://apps.microsoft.com/detail/xpdp273c0xhqh2?gl=CA&hl=en-CA"],
      ["iTunes","Media","Manage a media library and play local content.","https://apps.microsoft.com/detail/9pb2mz1zmb1s?gl=CA&hl=en-CA"],
      ["Apple Devices","iPhone","Back up, sync and update an iPhone or iPad.","https://apps.microsoft.com/detail/9np83lwlpz9k?gl=CA&hl=en-CA"],
      ["Claude","AI","Work with Claude on writing, analysis and development.","https://apps.microsoft.com/detail/9p6k58ths811?gl=CA&hl=en-CA"],
      ["Minecraft Education","Learning","Explore classroom activities in shared worlds.","https://apps.microsoft.com/detail/9nblggh4r2r6?gl=CA&hl=en-CA"],
      ["Discord","Community","Follow project servers, announcements and voice channels.","https://apps.microsoft.com/detail/xpdc2rh70k22mn?gl=CA&hl=en-CA"],
      ["HP","Devices","Manage supported HP devices and printing.","https://apps.microsoft.com/detail/9n9phdt62w94?gl=CA&hl=en-CA"],
      ["Netflix","Streaming","Browse and watch Netflix titles.","https://apps.microsoft.com/detail/9wzdncrfj3tj?gl=CA&hl=en-CA"],
      ["Windows Scan","Scanning","Capture documents from a connected scanner.","https://apps.microsoft.com/detail/9wzdncrfj3pv?gl=CA&hl=en-CA"],
      ["iCloud","Sync","Sync Apple photos and files with Windows.","https://apps.microsoft.com/detail/9pktq5699m62?gl=CA&hl=en-CA"],
      ["Prime Video for Windows","Streaming","Watch Prime Video on your PC.","https://apps.microsoft.com/detail/9p6rc76msmmj?gl=CA&hl=en-CA"],
      ["Microsoft Teams","Meetings","Join calls and collaborate in workspaces.","https://apps.microsoft.com/detail/xp8bt8dw290mpq?gl=CA&hl=en-CA"],
      ["Zoom Workplace","Meetings","Host and join video meetings.","https://apps.microsoft.com/detail/xp99j3kp4xz4vv?gl=CA&hl=en-CA"],
      ["NVIDIA Control Panel","Graphics","Manage settings for supported NVIDIA graphics cards.","https://apps.microsoft.com/detail/9nf8h0h7wmlt?gl=CA&hl=en-CA"],
      ["Facebook","Social","Follow groups and conversations.","https://apps.microsoft.com/detail/9wzdncrfj2wl?gl=CA&hl=en-CA"],
      ["Canon PRINT","Printing","Print and scan with supported Canon devices.","https://apps.microsoft.com/detail/9pmk584kqvc2?gl=CA&hl=en-CA"]
    ],
    "telegram": [
      ["BotFather","Telegram","@BotFather · Create and manage Telegram bots for your projects. Keep each bot token private.","https://t.me/BotFather"],
      ["IFTTT","Third party","@IFTTT · Connect app events to a Telegram group or channel.","https://t.me/IFTTT"],
      ["GitHub notifications","Third party","@GitHubBot · Follow events in public repositories from Telegram. Check the operator before authorizing access.","https://t.me/GitHubBot"],
      ["Skeddy","Third party","@SkeddyBot · Set one-time and recurring reminders in chat.","https://t.me/SkeddyBot"],
      ["Controller Bot","Third party","@ControllerBot · Prepare channel posts and inspect channel statistics. Review any admin permissions requested.","https://t.me/ControllerBot"],
      ["Telegraph","Verified profile","@telegraph · Manage long-form articles and check page views.","https://t.me/telegraph"],
      ["VoteBot","Polls","@vote · Create a poll and share it with a group.","https://t.me/vote"],
      ["Quiz Bot","Verified profile","@QuizBot · Build multiple-choice quizzes for study or community challenges.","https://t.me/QuizBot"],
      ["Stickers Bot","Verified profile","@Stickers · Create and organize custom sticker packs.","https://t.me/Stickers"],
      ["Wikipedia Search","Inline search","@wiki · Look up a Wikipedia entry while writing a message.","https://t.me/wiki"]
    ],
    "crypto": [
      ["Cryptocurrency Alerting","Alerts","Send custom price and market notifications to Telegram.","https://cryptocurrencyalerting.com/guide/telegram-bitcoin-bot.html"],
      ["Coinwink","Alerts","Compare price thresholds and delivery by Telegram, email or SMS.","https://coinwink.com/alerts"],
      ["CoinMarketCap Bot","Price lookup","Look up token prices in a group chat. See the publisher’s guide for the bot handle.","https://coinmarketcap.com/academy/article/cmc-telegram-bot-101"],
      ["Freqtrade + FreqAI","ML research","Build and backtest Python strategies with optional predictive models. Freqtrade also supports live execution.","https://www.freqtrade.io/en/latest/freqai/"],
      ["Hummingbot","Rule-based","Open-source framework for building and running market-making strategies.","https://hummingbot.org/docs/"],
      ["OctoBot","AI optional","Self-hosted trading bot with AI, grid, DCA and TradingView integrations.","https://github.com/Drakkar-Software/OctoBot"],
      ["Jesse","Python","Research, backtest and run custom trading strategies in Python.","https://github.com/jesse-ai/jesse"],
      ["Coinrule","AI + rules","Compose trading rules and evaluate signals before enabling automatic orders.","https://coinrule.com/ai-trading/"],
      ["Cryptohopper","AI optional","Compare automated strategies. AI Strategy Designer requires an eligible paid plan. Exchange restrictions apply.","https://support.cryptohopper.com/en/articles/9010180-how-can-i-trade-with-the-trading-bot"],
      ["Bitsgap","AI assistant","Compare grid and DCA bots with AI-assisted tools. Availability depends on the connected exchange.","https://bitsgap.com/pricing"]
    ]
  };
  const examples = {
    "iphone-automations": [
      ["Start the day","Wake-up alarm stops","Get the current weather and today’s calendar events. Combine them in Text, then Show Result."],
      ["Start a shift","Arrive at work","Set Work Focus, then show a reminder to check your shift notes."],
      ["End a shift","Leave work","Turn off Work Focus and open your personal reminders list."],
      ["CarPlay commute","CarPlay connects","Get travel time to work and show a notification with the estimated journey time."],
      ["Evening wind-down","Sleep Focus starts","Set brightness to 20 percent and set media volume to a comfortable low level."],
      ["Battery saver","Battery below 25%","Turn on Low Power Mode and show a charging reminder."],
      ["Charging target","Battery above 80%","Show a notification that your phone has reached its charge target."],
      ["Home arrival","Home Wi-Fi joins","Show your household reminders and shopping list."],
      ["Reading session","Books opens","Turn on Reading Focus for 30 minutes using Adjust Date and Set Focus."],
      ["NFC journal","Desk tag scanned","Use an NFC automation to open a chosen journal note in Apple Notes."]
    ],
    "chatgpt-automations": [
      ["Morning market brief","Weekdays 6 AM","Summarize overnight market moves in Canada, the US and China. Give timestamps, primary links and today’s economic releases."],
      ["AI release tracker","Mondays 8 AM","Check official OpenAI, Anthropic and OpenClaw releases for the last seven days. Explain changes relevant to coding agents."],
      ["iPhone discovery","Fridays 5 PM","Find three useful iPhone shortcuts or widgets. Include the source, required apps and one practical use each."],
      ["Research digest","Tuesdays 9 AM","Find recent empirical studies on adolescent emotion regulation and peer relationships. Include study design, sample, limitations and DOI."],
      ["Innerverse67 script","Wednesdays 7 AM","Write an original 25-second reflection about imagination or self-awareness. Include a hook, practical exercise and closing line."],
      ["Sports calendar","Daily 6:15 AM","List today’s NHL, NBA and MLB games in Pacific time. Use official schedules and omit leagues with no games."],
      ["Weekly review","Sundays 6 PM","Ask me what shipped, what remains blocked and which one thing I want to finish next week."],
      ["Nightwave practice","Saturdays 2 PM","Give me one short FL Studio exercise on original sound design, arrangement or mixing. Rotate techniques."],
      ["App discovery","Thursdays 4 PM","Check Canadian iPhone and Windows free app charts. Pick three useful tools for productivity or video editing and link the listings."],
      ["Evening reflection","Daily 9 PM","Give me one brief journaling question about confidence, self-worth or connection. Keep it concrete and gentle."]
    ],
    "claude-automations": [
      ["Pull request digest","Weekdays 8 AM","Summarize open pull requests in the selected repo. Flag missing test evidence, outstanding reviews and the oldest blockers."],
      ["CI failure triage","Weekdays 9 AM","Read failed checks from the past day. Group recurring errors, name affected jobs and suggest the first diagnostic step."],
      ["Dashboard regression review","Fridays 2 PM","Inspect this week’s dashboard changes for regressions in mobile layouts, empty states and feed refresh logic. Cite file paths."],
      ["Release note draft","Fridays 4 PM","Draft user-facing release notes from merged changes since last Friday. Separate new features from fixes."],
      ["Dependency review","Mondays 10 AM","Summarize open dependency update requests. Identify major version changes and link migration guides where available."],
      ["Test coverage review","Tuesdays 2 PM","Compare the last seven days of changes with updated tests. Suggest three high-value missing regression cases."],
      ["Documentation drift","Wednesdays 10 AM","Compare documented setup and commands with package scripts and routes. List discrepancies with proposed wording."],
      ["Data migration review","Thursdays 11 AM","Read pending migrations and summarize data changes, compatibility concerns and rollback prerequisites. Do not execute SQL."],
      ["Accessibility review","Saturdays 10 AM","Review recently changed templates for missing labels, keyboard access and focus handling. Separate confirmed findings from manual checks."],
      ["Project handoff","Sundays 5 PM","Prepare a handoff from recent commits, issues and open PRs. Identify decisions still needed and link the supporting evidence."]
    ],
    "openclaw-cron": [
      ["Agent Office morning rollup","0 6 * * *","Summarize active goals, due reminders and blockers from Agent Office. Group by project."],
      ["Failed job check","0 */6 * * *","List failed or overdue scheduled jobs from the last six hours. Include job name, last successful run and next planned run."],
      ["Railway deployments","15 8 * * 1-5","Review deployment statuses since yesterday. Flag failed builds and services still waiting for approval."],
      ["Market feed freshness","30 7 * * 1-5","Compare last successful timestamps for market feeds. Distinguish stale cached data from unavailable sources."],
      ["Farm Bot queue review","0 12 * * *","Report pending, failed and duplicate queue items. Do not post, retry or change queue states."],
      ["GitHub review queue","0 15 * * 1-5","List open pull requests with failing checks or outstanding review requests. Group by repository."],
      ["Platform release digest","0 9 * * 1","Summarize notable Platform Watch releases from the past week with links to the original announcements."],
      ["Audit follow-up","30 10 * * 6","Compare open audit items against merged fixes. Identify which issues still lack verification evidence."],
      ["Weekly content queue","0 16 * * 0","Review available Innerverse67 drafts and suggest a seven-day publication order. Leave all drafts unpublished."],
      ["Monthly project inventory","0 9 1 * *","List active repositories and their corresponding Railway services. Report unmapped projects and recent deployment activity."]
    ]
  };
  const meta = {
    "claude": ["Claude Code","Top 10 Claude Code plugins","Editorial picks from Anthropic’s directory for building, reviewing and maintaining software.","Anthropic directory","https://github.com/anthropics/claude-plugins-official"],
    "codex": ["Codex","Top 10 Codex plugins","Editorial picks from the OpenAI catalogue for dashboards, development and creative work.","OpenAI directory","https://github.com/openai/plugins"],
    "ios": ["iOS apps","Top 20 free iPhone apps","Canadian App Store chart snapshot · December 27, 2026. Free downloads may include paid features.","Current chart","https://apps.apple.com/ca/iphone/charts"],
    "windows": ["Windows apps","Top 20 free Windows apps","Microsoft Store Canada chart snapshot · December 27, 2026. Some apps require a subscription or compatible hardware.","Current chart","https://apps.microsoft.com/collections/computed/apps/topfree?gl=CA&hl=fr-CA"],
    "telegram": ["Telegram","Top 10 Telegram bots","Selected for automation, publishing and group tools. Check the handle and requested permissions. Never send login codes or tokens to a bot.","Telegram bot guide","https://core.telegram.org/bots"],
    "crypto": ["Crypto","Top 10 crypto bots","Editorial list by use case. The first three provide information and alerts. The others can execute trades. AI labels describe features, not performance.","Canadian platform registry","https://www.securities-administrators.ca/crypto-platforms-regulation-and-enforcement-actions/crypto-platforms-authorized-to-do-business-with-canadians/"],
    "iphone-automations": ["iOS Shortcuts","Top 10 iPhone automations","In Shortcuts, choose Automation, add the trigger and build the actions below. Some actions require confirmation.","Apple guide","https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios"],
    "chatgpt-automations": ["ChatGPT","Top 10 ChatGPT automations","Copy a task request into ChatGPT and review its schedule and available tools. Times use Vancouver local time.","Scheduled tasks","https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt"],
    "claude-automations": ["Claude Code","Top 10 Claude Code automations","Suggested cloud tasks. Choose a repository and set the schedule in Claude Code. Review repository and connector permissions first.","Claude Code guide","https://code.claude.com/docs/en/routines"],
    "openclaw-cron": ["OpenClaw cron","Top 10 OpenClaw cron jobs","Five-field schedules in America/Vancouver. Copy a job brief, then set the schedule, timezone and authorized sources in OpenClaw.","Scheduling guide","https://docs.openclaw.ai/automation/cron-jobs/schedules"]
  };
  const templates = new Map();
  for (const [id,entries] of Object.entries(examples)) {
    items[id] = entries.map(([name,trigger,action])=>{
      const label = meta[id][0];
      const title = id === 'openclaw-cron' ? 'Cron: '+trigger : id === 'iphone-automations' ? 'Trigger: '+trigger : 'Schedule: '+trigger;
      const steps = [label+' · '+name,title];
      if (id !== 'iphone-automations') steps.push('Time zone: America/Vancouver');
      steps.push(action);
      if (id !== 'iphone-automations') steps.push('Use only available, authorized sources. Flag missing data. Return a read-only report without changing files or contacting others.');
      templates.set(name,{label, text:steps.join('\n')});
      return [name,trigger,action,''];
    });
  }
  const lists = Object.fromEntries(Object.keys(meta).map(id=>[id,[...meta[id],items[id]]]));
  return {lists,templates};
})();
