(function () {
  // Every entry is assigned to ONE category group. Cards are collapsible, the
  // category groups are collapsible, and the cost graph lives at the very bottom.
  const ais = [
    // ---------------------------------------------------------------- Chatbots
    {
      name: "ChatGPT",
      company: "OpenAI",
      updateLinks: [{"label": "OpenAI model release notes", "url": "https://help.openai.com/en/articles/9624314-model-release-notes"}],
      website: "https://chatgpt.com/",
      group: "Chatbots",
      kind: "OpenAI model family",
      bestFor: "Reasoning, coding, multimodal work, agents, writing, and daily productivity",
      strengths: ["Reasoning", "Coding", "Multimodal", "Agents"],
      api: "Public API",
      apiNote: "Full developer API across the GPT, realtime, and image model lines.",
      limits: "Cost scales sharply with reasoning effort; rate limits on lower tiers.",
      generalUseCases: ["Deep reasoning and complex problem solving", "Coding, debugging, and repo planning", "Writing, editing, summarization, and research", "Agentic task execution and multimodal workflows"],
      submodels: [
        model("GPT-6.2 Astra", "Latest flagship", "Newest top OpenAI model (Nov 17, 2026) and the escalation tier above Sol for the hardest reasoning, coding, and long-running agent work; available in ChatGPT Work, Codex, and the API.", "Best for the hardest reasoning, research, and high-value agentic tasks", "High", "Very heavy"),
        model("GPT-6.2 Sol", "Default workhorse", "Mid-priced GPT-6.2 tier released alongside Astra (Nov 17, 2026); replaces GPT-6.1 Sol as the default in ChatGPT Work and powers the GPT-6.2 option in Chat.", "Best for most premium assistant, coding, and agent work", "High", "Heavy"),
        model("GPT-6.1 Terra", "Balanced", "GPT-6.1 tier (Oct 26, 2026) balancing capability, speed, and cost; selectable in ChatGPT Work and Codex.", "Best for everyday professional work at lower cost than Sol", "Medium", "Moderate"),
        model("GPT-6 Luna", "Fast / entry", "Entry GPT-6 tier built for speed and low cost across everyday assistant use.", "Best for chat, quick answers, lightweight product features, and high volume", "Low", "Light to moderate"),
        model("GPT-realtime-1.5", "Voice", "Realtime multimodal model optimized for low-latency voice and live conversational agents.", "Best for voice agents, call flows, and live assistant apps", "High", "Very heavy"),
        model("GPT-image-1.5", "Image", "Image model for generating, editing, and transforming visual content from text or visual prompts.", "Best for thumbnails, mockups, ads, design concepts, and visual content", "High", "Heavy")
      ]
    },
    {
      name: "Claude",
      company: "Anthropic",
      updateLinks: [{"label": "Anthropic release notes", "url": "https://docs.anthropic.com/en/release-notes/overview"}],
      website: "https://claude.ai/",
      group: "Chatbots",
      kind: "Anthropic model family",
      bestFor: "Long-form writing, careful analysis, codebases, agents, and thoughtful reasoning",
      strengths: ["Writing", "Coding", "Reasoning", "Long context"],
      api: "Public API",
      apiNote: "Developer API across the Fable, Opus, Sonnet, and Haiku tiers, plus the Agent SDK.",
      limits: "Flagship Opus tier is expensive; tighter free-tier message caps.",
      generalUseCases: ["Long-form writing and editing", "Codebase reasoning and agentic coding", "Business planning and analysis", "Document summarization and careful explanations"],
      submodels: [
        model("Claude Fable 5.2", "Latest release", "Newest Claude model (Nov 9, 2026); Anthropic says it generates output up to 30% faster than Fable 5.1 at a lower price. Available on the API, AWS, Google Cloud, and Azure.", "Best for frontier coding, long-running agents, and premium writing and analysis", "High", "Heavy"),
        model("Claude Mythos 5.2", "Restricted access", "Same underlying model as Fable 5.2 with fewer safeguards, released Nov 9, 2026; limited to approved organizations.", "Best for vetted security and research work at approved organizations", "High", "Heavy"),
        model("Claude Opus 5.5", "Flagship", "Top Claude 5.5 tier for hard reasoning, coding, long-running agents, and premium-quality outputs.", "Best for hardest coding jobs, strategic analysis, and deep writing", "High", "Heavy"),
        model("Claude Sonnet 5.5", "Balanced", "Mid-tier Claude 5.5 model balancing capability, speed, and cost for everyday coding and agentic work.", "Best for most day-to-day coding, writing, analysis, and assistant workflows", "Medium", "Moderate"),
        model("Claude Haiku 5.5", "Fast", "Lightweight Claude 5.5 model tuned for speed, throughput, and lower-cost assistant flows.", "Best for summaries, support bots, routing, and quick responses", "Low", "Light")
      ]
    },
    {
      name: "Gemini",
      company: "Google",
      updateLinks: [{"label": "Gemini API changelog", "url": "https://ai.google.dev/gemini-api/docs/changelog"}],
      website: "https://gemini.google.com/",
      group: "Chatbots",
      kind: "Google model family",
      bestFor: "Google apps, coding, agents, multimodal work, and search-linked productivity",
      strengths: ["Google stack", "Agents", "Multimodal", "Coding"],
      api: "Public API",
      apiNote: "Available via Google AI Studio and Vertex AI across the Gemini line.",
      limits: "Best value is inside the Google ecosystem; quotas vary by tier.",
      generalUseCases: ["Drafting in Gmail, Docs, Sheets, and Slides", "Search-connected answers and productivity", "Agentic workflows through the Google ecosystem", "Video, audio, image, and multimodal creation"],
      submodels: [
        model("Gemini 4 Neon", "Latest balanced", "Newest Gemini 4 model (Nov 18, 2026), balancing intelligence, speed, and cost; ~$3/$15 per 1M tokens. The pick for most paying users.", "Best for everyday advanced reasoning, coding, and agent workflows", "Medium", "Moderate"),
        model("Gemini 4 Carbon", "Top reasoning", "Gemini 4's strongest tier for the hardest, long-horizon problems (GA Nov 10, 2026); the priciest Gemini 4 option.", "Best for hard reasoning, research, and complex developer workflows", "High", "Heavy"),
        model("Gemini 4 Hydrogen", "Fast / free tier", "Flash-style Gemini 4 model (Nov 12, 2026); the cheapest per token and the only Gemini 4 model on the free tier.", "Best for fast assistants, high-volume agents, and Google app productivity", "Low", "Light to moderate"),
        model("Gemini 4 Argon", "Stable production", "First Gemini 4 release (Oct 13, 2026), now mainly API-only and suited to stable production pipelines.", "Best for pinned production pipelines that need a fixed model", "Medium", "Moderate"),
        model("Gemini Omni 1.2 Flash", "Create anything", "Generative media model (Nov 5, 2026) that creates video/audio from text, images, video, or audio inputs.", "Best for video generation, audio/video remixes, and creative media workflows", "High", "Heavy")
      ]
    },
    {
      name: "Gemma",
      company: "Google",
      updateLinks: [{"label": "Gemma releases", "url": "https://ai.google.dev/gemma/docs/releases"}, {"label": "Gemma 4 announcement", "url": "https://blog.google/innovation-and-ai/technology/developers-tools/gemma-4/"}],
      website: "https://deepmind.google/models/gemma/",
      group: "Chatbots",
      kind: "Open model family",
      bestFor: "Self-hosted and on-device models from Google, from phones and laptops up to a single GPU",
      strengths: ["Open weights", "On-device", "Multimodal", "Fine-tuning"],
      api: "Open weights + Google AI Studio",
      apiNote: "Apache 2.0 weights on Hugging Face, Kaggle, Ollama, and LM Studio; also runs hosted in Google AI Studio and Vertex AI.",
      limits: "Below Gemini 4 on the hardest tasks; you own hosting, scaling, and safety tuning.",
      generalUseCases: ["Local and offline assistants", "On-device and edge apps", "Fine-tuning on private data", "Low-cost self-hosted agents"],
      submodels: [
        model("Gemma 4 31B", "Open flagship", "Largest Gemma 4 model (Apr 2, 2026): a dense model Google positions for maximum quality. About 17.5 GB at 4-bit.", "Best for the highest-quality self-hosted Gemma work on one GPU", "Open weights", "Moderate", [{"label": "Gemma 4 model card", "url": "https://ai.google.dev/gemma/docs/core/model_card_4"}]),
        model("Gemma 4 26B A4B", "Efficient MoE", "Mixture-of-experts Gemma 4 model (Apr 2, 2026) that activates about 3.8B parameters per token, so it runs fast for its size.", "Best for fast, capable self-hosted assistants and agents", "Open weights", "Light", [{"label": "Gemma 4 model card", "url": "https://ai.google.dev/gemma/docs/core/model_card_4"}]),
        model("Gemma 4 12B", "Laptop", "Later addition (Jun 3, 2026) between E4B and 26B: a unified, encoder-free multimodal model that fits in about 16 GB of memory.", "Best for local multimodal work on a laptop", "Open weights", "Light", [{"label": "Gemma 4 12B announcement", "url": "https://blog.google/innovation-and-ai/technology/developers-tools/introducing-gemma-4-12b/"}]),
        model("Gemma 4 E4B", "Edge", "Effective-4B edge model (Apr 2, 2026) for phones and small devices, with audio input as well as text and images.", "Best for on-device assistants and mobile apps", "Very low", "Very light", [{"label": "Gemma 4 model card", "url": "https://ai.google.dev/gemma/docs/core/model_card_4"}]),
        model("Gemma 4 E2B", "Smallest edge", "Smallest Gemma 4 model (Apr 2, 2026), about 2.9 GB at 4-bit, with audio input.", "Best for low-memory devices and offline features", "Very low", "Very light", [{"label": "Gemma 4 model card", "url": "https://ai.google.dev/gemma/docs/core/model_card_4"}]),
        model("MedGemma 2", "Health", "Health-focused models built on Gemma 4 (Dec 3, 2026) in 26B MoE and E4B sizes for clinical agent research; not meant to inform diagnosis or treatment.", "Best for health AI research and prototyping", "Open weights", "Light")
      ]
    },
    {
      name: "Grok",
      company: "xAI",
      updateLinks: [{"label": "xAI news", "url": "https://x.ai/news"}, {"label": "xAI docs", "url": "https://docs.x.ai/docs"}],
      website: "https://grok.com/",
      group: "Chatbots",
      kind: "xAI model family",
      bestFor: "Real-time web/X search, coding, reasoning, voice, images, and video generation",
      strengths: ["Real-time", "Social", "Coding", "Media"],
      api: "Public API",
      apiNote: "xAI API for the main model plus image/video and voice endpoints.",
      limits: "Best context is tied to X; media APIs are pricey.",
      generalUseCases: ["Live web and X-aware context", "Coding and technical help", "Real-time search and trend interpretation", "Image, video, and voice generation"],
      submodels: [
        model("Grok 4.7", "Latest main model", "xAI's newest public flagship for chat, coding, reasoning, tool use, vision, and real-time search; ~$2/$6 per 1M tokens. Grok 4.8 and Grok 5 have not shipped yet.", "Best for real-time reasoning, coding, and X/web-aware assistance", "Medium", "Moderate"),
        model("Grok Imagine API", "Image / video", "Dedicated xAI media API for image and short video generation workflows.", "Best for visuals, short videos, social media assets, and creative generation", "High", "Heavy"),
        model("Grok Voice 3.0", "Voice", "Latest xAI voice model/API layer for speech-first assistant experiences.", "Best for voice agents, live chat, and conversational interfaces", "High", "Very heavy")
      ]
    },
    {
      name: "Microsoft 365 Copilot",
      company: "Microsoft",
      updateLinks: [{"label": "Microsoft 365 Copilot release notes", "url": "https://learn.microsoft.com/en-us/copilot/microsoft-365/release-notes"}],
      website: "https://www.microsoft.com/en-us/microsoft-365/copilot",
      group: "Chatbots",
      kind: "Enterprise assistant",
      bestFor: "Work documents, enterprise knowledge, meetings, secure workflows, and internal agents",
      strengths: ["Enterprise", "Office", "Meetings", "Work data"],
      api: "Enterprise only",
      apiNote: "No public model API; extend via Copilot Studio and Microsoft Graph inside a tenant.",
      limits: "Requires enterprise licensing; pricing is bundled and opaque.",
      generalUseCases: ["Meeting recaps and action items", "Word, Excel, PowerPoint, Teams, and Outlook help", "Enterprise search across work data", "Custom internal agents and process automation"],
      submodels: [
        model("Microsoft 365 Copilot core", "Work assistant", "Main Microsoft 365 Copilot experience grounded in Microsoft Graph and workplace context.", "Best for email, docs, meetings, spreadsheets, and enterprise productivity", "Bundled / enterprise", "Opaque"),
        model("Copilot Studio agents", "Custom", "Custom enterprise agents that connect to internal tools, systems, and workflows.", "Best for operations, approvals, internal support, and workflow automation", "Enterprise variable", "Variable")
      ]
    },
    {
      name: "Meta AI / Muse & Llama",
      company: "Meta",
      updateLinks: [{"label": "Meta AI blog", "url": "https://ai.meta.com/blog/"}],
      website: "https://www.llama.com/",
      group: "Chatbots",
      kind: "Open model family",
      bestFor: "Consumer assistants, open-model workflows, social products, and deployable Muse and Llama stacks",
      strengths: ["Open models", "Consumer", "Social", "Deployable"],
      api: "Open weights",
      apiNote: "Muse Spark Open, Muse Glimmer, and Llama weights are downloadable; Muse Spark 1.3 runs inside Meta AI.",
      limits: "You own the hosting, scaling, and safety tuning.",
      generalUseCases: ["Open-model experimentation and deployment", "Everyday assistant use in Meta products", "Custom model hosting and fine-tuning", "Social product AI features"],
      submodels: [
        model("Muse Spark 1.3", "Proprietary flagship", "Meta Superintelligence Labs' current proprietary flagship (Sep 2026) behind Meta AI.", "Best for Meta AI assistant use across Meta's apps", "Medium", "Moderate"),
        model("Muse Spark Open", "Open-weight flagship", "Open-weight Muse model (Oct 15, 2026): 816B total / 42B active MoE under the Muse Model License.", "Best for self-hosted frontier open-model work", "Open weights", "Heavy"),
        model("Muse Glimmer", "Compact open", "30B open-weight Muse model under Apache 2.0 (Aug 2026).", "Best for affordable self-hosting and fine-tuning", "Open weights", "Light"),
        model("Llama 4 Maverick", "Legacy open", "Last Llama release (April 2025); still widely deployed. No Llama 5 has been announced.", "Best for existing Llama stacks and open-model experimentation", "Low", "Moderate")
      ]
    },
    {
      name: "DeepSeek",
      company: "DeepSeek",
      updateLinks: [{"label": "DeepSeek API news", "url": "https://api-docs.deepseek.com/news"}],
      website: "https://www.deepseek.com/",
      group: "Chatbots",
      kind: "Low-cost open model",
      bestFor: "Low-cost reasoning, coding, technical workflows, and budget-conscious AI apps",
      strengths: ["Cheap", "Coding", "Reasoning", "Open weights"],
      api: "Public API",
      apiNote: "Very low-cost API; open weights also available to self-host.",
      limits: "Smaller multimodal coverage; data-residency considerations for some teams.",
      generalUseCases: ["Code generation and debugging", "Reasoning-heavy prompts", "Budget AI deployments", "Developer experimentation"],
      submodels: [
        model("DeepSeek V4 Pro", "Latest flagship", "DeepSeek flagship: 1.6T-parameter MoE (~49B active) with a 1M-token context window; trackers list a refreshed snapshot in late Nov 2026.", "Best for hard reasoning, coding, and long-context technical work", "Low", "Light"),
        model("DeepSeek V4.1 Flash", "Efficient", "Updated lighter V4 MoE model (Oct 17, 2026 snapshot, 1M context) tuned for fast, low-cost deployment.", "Best for coding, general productivity, and low-cost assistants", "Very low", "Very light"),
        model("DeepSeek R1", "Reasoning", "Reasoning-focused model optimized for step-by-step thinking, logic, math, and technical tasks.", "Best for math, logic, coding, and deep reasoning", "Low", "Light")
      ]
    },
    {
      name: "Mistral",
      company: "Mistral AI",
      updateLinks: [{"label": "Mistral changelog", "url": "https://docs.mistral.ai/getting-started/changelog/"}],
      website: "https://mistral.ai/",
      group: "Chatbots",
      kind: "Open / enterprise model",
      bestFor: "Open-weight enterprise models, coding agents, private deployments, and efficient multimodal work",
      strengths: ["Open models", "Enterprise", "Coding", "Efficient"],
      api: "Public API + open weights",
      apiNote: "La Plateforme API plus downloadable open-weight models for private hosting.",
      limits: "Frontier quality trails the largest closed models on the hardest tasks.",
      generalUseCases: ["Private AI deployments", "Enterprise copilots", "Low-latency assistants", "Code agents and developer tools"],
      submodels: [
        model("Mistral Large 4", "Flagship", "Newest Mistral flagship (Oct 2026) for reasoning, multilingual work, and enterprise use.", "Best for enterprise reasoning, private deployment, and high-quality output", "Medium", "Moderate"),
        model("Mistral Medium 3.5", "Efficient agentic", "Frontier-class multimodal model optimized for agentic and coding use cases at lower cost.", "Best for agentic workflows, coding, and cost-aware enterprise apps", "Low", "Light"),
        model("Mistral Small 4", "Compact open-weight", "Small, efficient Apache 2.0 model for fast, low-cost on-device and private deployments.", "Best for lightweight assistants and edge/private hosting", "Very low", "Very light"),
        model("Devstral 2", "Code agents", "Mistral code-agent model for solving software engineering tasks and building developer agents.", "Best for autonomous coding agents and repo tasks", "Low", "Light")
      ]
    },
    {
      name: "Qwen",
      company: "Alibaba / Qwen",
      updateLinks: [{"label": "Qwen blog", "url": "https://qwenlm.github.io/blog/"}],
      website: "https://qwen.ai/",
      group: "Chatbots",
      kind: "Open / agentic model",
      bestFor: "Agentic workflows, multilingual tasks, coding, visual agents, and low-cost deployment",
      strengths: ["Agentic", "Open models", "Multilingual", "Coding"],
      api: "Public API + open weights",
      apiNote: "DashScope API plus widely available open weights for self-hosting.",
      limits: "Western tooling and docs are thinner; some models region-gated.",
      generalUseCases: ["Agentic desktop and mobile workflows", "Coding and technical assistants", "Multilingual applications", "Image generation and editing"],
      submodels: [
        model("Qwen4-Max", "Latest flagship", "Alibaba's newest flagship (Nov 16, 2026) for top-tier reasoning, coding, and agentic workflows.", "Best for hard reasoning, multilingual assistants, and agents", "Medium", "Moderate"),
        model("Qwen 3.6", "Open agentic", "Apache 2.0 Qwen family (MoE + dense) focused on agentic workflows, reasoning, and visual/desktop task execution.", "Best for self-hosted agentic apps and automation", "Low", "Light"),
        model("Qwen3-Coder-Plus", "Coding", "Coding-focused Qwen model series for developer workflows and programming tasks.", "Best for code generation, debugging, and coding assistants", "Low", "Light"),
        model("Qwen Image 2.0", "Image", "Qwen image model family for image generation and editing workflows.", "Best for visual generation, edits, thumbnails, and creative assets", "Low", "Moderate")
      ]
    },
    {
      name: "Kimi",
      company: "Moonshot AI",
      updateLinks: [{"label": "Moonshot/Kimi changelog", "url": "https://platform.moonshot.ai/docs/changelog"}],
      website: "https://www.kimi.com/",
      group: "Chatbots",
      kind: "Long-context model",
      bestFor: "Long-context work, coding agents, document analysis, websites, and agent swarms",
      strengths: ["Long context", "Coding", "Agents", "Docs"],
      api: "Public API",
      apiNote: "Moonshot API with strong long-context and tool-calling support.",
      limits: "Newer ecosystem; fewer third-party integrations than the majors.",
      generalUseCases: ["Full-stack website generation", "Document and file analysis", "Long-context research", "Coding assistants and codebase tasks"],
      submodels: [
        model("Kimi K3.1 Pro", "Latest flagship", "Newest Moonshot flagship, live in the Kimi app and API, with open weights on Hugging Face (early Nov 2026) under a custom license.", "Best for long-context reasoning, coding, and agent-style workflows", "Medium", "Moderate"),
        model("Kimi K2.7 Code", "Coding", "Kimi coding-focused model (+21.8% over K2.6 on Kimi Code Bench v2), with a HighSpeed variant offering ~6x faster inference.", "Best for building websites and repo-level coding", "Medium", "Moderate"),
        model("Kimi Agent Swarm", "Agents", "Multi-agent workflow mode for larger tasks that benefit from parallel specialized agents.", "Best for large projects, research batches, and complex build workflows", "Medium", "Heavy")
      ]
    },
    {
      name: "Cohere",
      company: "Cohere",
      updateLinks: [{"label": "Cohere changelog", "url": "https://docs.cohere.com/changelog"}],
      website: "https://cohere.com/",
      group: "Chatbots",
      kind: "Enterprise / retrieval",
      bestFor: "Enterprise AI, private deployments, retrieval, search, reranking, and secure workflows",
      strengths: ["Enterprise", "RAG", "Rerank", "Security"],
      api: "Public API + private deploy",
      apiNote: "API plus private/VPC deployment for Command, Embed, and Rerank families.",
      limits: "Less consumer-facing; positioned for enterprise retrieval over open chat.",
      generalUseCases: ["Enterprise search and retrieval", "RAG applications", "Secure business assistants", "Reranking and classification workflows"],
      submodels: [
        model("Command family", "Enterprise LLM", "Cohere enterprise LLM family for secure business automation, private AI workflows, and assistants.", "Best for enterprise copilots and business process automation", "Medium", "Moderate"),
        model("Embed family", "Embeddings", "Embedding models for turning documents and text into searchable vector representations.", "Best for semantic search, RAG, memory, and knowledge bases", "Low", "Light"),
        model("Rerank family", "Retrieval", "Reranking models that improve search quality by sorting retrieved documents by relevance.", "Best for RAG accuracy, search refinement, and document ranking", "Low", "Light")
      ]
    },
    {
      name: "NVIDIA Nemotron / Cosmos",
      company: "NVIDIA",
      updateLinks: [{"label": "NVIDIA AI blog", "url": "https://blogs.nvidia.com/blog/category/generative-ai/"}, {"label": "NVIDIA API catalog", "url": "https://build.nvidia.com/explore/discover"}],
      website: "https://www.nvidia.com/en-us/ai-data-science/foundation-models/nemotron/",
      group: "Chatbots",
      kind: "Open model family",
      bestFor: "Open agentic reasoning, efficient on-device models, physical AI, and NIM-deployed enterprise workflows",
      strengths: ["Open models", "Agentic", "NIM deploy", "Physical AI"],
      api: "Open weights + NIM API",
      apiNote: "Open-weight models on Hugging Face plus optimized NVIDIA NIM microservices for flexible, high-performance deployment.",
      limits: "Best value on NVIDIA hardware; more infra/enterprise-oriented than a consumer chat app.",
      generalUseCases: ["Building agentic AI applications", "Efficient on-device and edge reasoning", "Physical AI, robotics, and world simulation", "Enterprise RAG, speech, and safety pipelines"],
      submodels: [
        model("Nemotron 3 Ultra", "Flagship", "550B-parameter mixture-of-experts model in the Nemotron 3 family for complex agentic reasoning and simulation.", "Best for demanding agentic reasoning, science, math, and multimodal work", "Open weights", "Heavy"),
        model("Nemotron 3 Super", "Balanced", "Mid-size Nemotron 3 open model balancing leading accuracy with efficiency for agentic AI apps.", "Best for high-quality open-model agents and assistants", "Open weights", "Moderate"),
        model("Nemotron 3 Nano", "Efficient", "Highly efficient small model on a hybrid Mamba-2 + Transformer MoE architecture with a 1M-token context, built for on-device agentic tasks.", "Best for on-device, edge, and low-cost agentic workloads", "Very low", "Light"),
        model("Cosmos 3", "Physical AI", "Open world foundation model unifying synthetic world generation, physical reasoning, and action simulation for robotics and autonomous vehicles.", "Best for robotics, autonomous vehicles, and physical AI simulation", "High", "Heavy"),
        model("Nemotron Speech", "Speech", "Leaderboard-topping open speech models, including a new ASR model for transcription and voice pipelines.", "Best for speech recognition and voice-enabled agents", "Open weights", "Light")
      ]
    },

    // --------------------------------------------------------------- AI Video
    {
      name: "Runway",
      company: "Runway",
      updateLinks: [{"label": "Runway updates", "url": "https://runwayml.com/research"}],
      group: "AI Video",
      kind: "Creative video studio",
      website: "https://runwayml.com/product",
      bestFor: "Production-style text-to-video, image-to-video, editing, motion control, and campaign assets",
      strengths: ["Cinematic", "Editing", "Workflow", "Multimodel"],
      api: "Public API / web app",
      apiNote: "Use the web studio for creative work and Runway API for product integrations where available.",
      limits: "High-quality generations are credit-heavy; best output still needs human direction and iteration.",
      generalUseCases: ["Cinematic prompt-to-video clips", "Image-to-video and product motion tests", "Ad concepts, trailers, and social clips", "Video editing, inpainting, and generative extensions"],
      submodels: [
        model("Runway Gen-4.5", "Flagship video", "Runway's high-end generation tier for realistic video, stronger prompt following, and production-grade motion.", "Best for polished cinematic shots, campaign assets, and high-value creative work", "High", "Heavy"),
        model("Runway studio", "Workflow", "A creative workspace that brings video, image, audio, editing, and model access into one production surface.", "Best for iterative creative direction and production workflows", "Subscription / tiered", "Moderate to heavy")
      ]
    },
    {
      name: "Sora",
      company: "OpenAI",
      updateLinks: [{"label": "OpenAI model release notes", "url": "https://help.openai.com/en/articles/9624314-model-release-notes"}, {"label": "OpenAI Sora", "url": "https://openai.com/sora/"}],
      group: "AI Video",
      kind: "Text / image to video",
      website: "https://sora.com/",
      bestFor: "Retired — kept for reference; use Veo, Kling, or Runway instead",
      strengths: ["Retired", "Realism", "Audio", "Scenes"],
      api: "Shut down",
      apiNote: "Retired: the Sora web/app experiences were discontinued April 26, 2026, and the Sora API shut down September 24, 2026.",
      limits: "No longer available — migrate to Veo, Kling, or Runway.",
      generalUseCases: ["Text-to-video concepts and visual ideation", "Image-to-video animation", "Short social and narrative clips", "Product visuals and mood exploration"],
      submodels: [
        model("Sora 2", "Retired", "OpenAI video model for detailed dynamic clips from text or images with audio; the Sora app was retired and the API shut down on September 24, 2026.", "Best for rich short-form visual concepts — migrate off before the API sunset", "High", "Heavy")
      ]
    },
    {
      name: "Google Flow / Veo",
      company: "Google",
      updateLinks: [{"label": "Google AI updates", "url": "https://blog.google/technology/ai/"}, {"label": "Gemini API changelog", "url": "https://ai.google.dev/gemini-api/docs/changelog"}],
      group: "AI Video",
      kind: "AI filmmaking tools",
      website: "https://labs.google/fx/tools/flow",
      bestFor: "Cinematic video generation through Google's Flow studio and Veo models",
      strengths: ["Veo", "Cinematic", "Google stack", "API"],
      api: "Public API",
      apiNote: "Veo is available through Google AI Studio / Gemini API for developer workflows and Flow for creative work.",
      limits: "Availability, resolution, quota, and model versions vary by product surface and account tier.",
      generalUseCases: ["Cinematic clips from prompts", "Video experiments in Google Flow", "Developer video generation via Gemini API", "Reference-driven concept work"],
      submodels: [
        model("Veo 3.1", "Google video model", "Google's video generation model for cinematic clips, prompt following, and native audio-oriented video workflows.", "Best for Google-stack creative work and API-backed video generation", "High", "Heavy"),
        model("Google Flow", "Filmmaking studio", "Creative studio built around Google's generative video, image, and custom creative tools.", "Best for ideating, refining, and assembling AI filmmaking concepts", "Subscription / tiered", "Moderate to heavy")
      ]
    },
    {
      name: "Leonardo AI",
      company: "Leonardo.Ai",
      updateLinks: [{"label": "Leonardo AI updates", "url": "https://leonardo.ai/news/"}],
      group: "AI Video",
      kind: "Image and motion studio",
      website: "https://app.leonardo.ai/",
      bestFor: "Image generation, visual style development, and image-to-motion creative assets",
      strengths: ["Images", "Motion", "Style", "Assets"],
      api: "Public API / web app",
      apiNote: "Best used as a visual asset pipeline; API availability depends on plan and product surface.",
      limits: "Video depth is strongest when paired with high-quality generated or uploaded stills.",
      generalUseCases: ["Concept art and character frames", "Image-to-video experiments", "Thumbnail and campaign asset generation", "Style exploration before video generation"],
      submodels: [
        model("Leonardo motion tools", "Image to motion", "Creative tools for moving from static AI imagery into short animated or motion assets.", "Best for turning still concepts into social-ready motion tests", "Medium", "Moderate")
      ]
    },
    {
      name: "Midjourney",
      company: "Midjourney",
      updateLinks: [{"label": "Midjourney updates", "url": "https://updates.midjourney.com/"}],
      group: "AI Video",
      kind: "Image-first creative lab",
      website: "https://www.midjourney.com/home",
      bestFor: "High-quality visual direction, style frames, key art, and concept imagery for video pipelines",
      strengths: ["Image quality", "Style", "Keyframes", "Concept"],
      api: "No official public API",
      apiNote: "Best treated as a premium image/keyframe generator; use exports as inputs for motion tools.",
      limits: "Not a full production video editor; official API access is limited or unavailable.",
      generalUseCases: ["Keyframe generation for video prompts", "Mood boards and styleframes", "Characters, products, and environment concepts", "Reference frames for Runway, Luma, Kling, or Pika"],
      submodels: [
        model("Midjourney image models", "Styleframes", "High-end image generation model family for art direction, visual exploration, and keyframe creation.", "Best for defining the visual look before animating in a video tool", "Medium", "Moderate")
      ]
    },
    {
      name: "Luma Dream Machine",
      company: "Luma AI",
      updateLinks: [{"label": "Luma updates", "url": "https://lumalabs.ai/news"}],
      group: "AI Video",
      kind: "Video and creative agents",
      website: "https://dream-machine.lumalabs.ai/",
      bestFor: "Image-to-video, text-to-video, brand-consistent creative work, and fast visual iteration",
      strengths: ["Motion", "Image-to-video", "Agents", "Brand"],
      api: "Public API / web app",
      apiNote: "Luma offers creative app workflows and API access for media generation products.",
      limits: "Short-form generation still needs iteration for faces, physics, and continuity.",
      generalUseCases: ["Animating product and concept stills", "Short cinematic prompt tests", "Brand asset exploration", "Rapid creative variations"],
      submodels: [
        model("Dream Machine / Ray", "Video model", "Luma's creative video generation surface for turning prompts and images into short video clips.", "Best for fast motion tests and visual ideation", "Medium", "Moderate to heavy")
      ]
    },
    {
      name: "Pika",
      company: "Pika",
      updateLinks: [{"label": "Pika updates", "url": "https://pika.art/blog"}],
      group: "AI Video",
      kind: "Idea-to-video platform",
      website: "https://pika.art/",
      bestFor: "Fast social video, effects, image animation, and playful transformations",
      strengths: ["Fast", "Effects", "Social", "Animation"],
      api: "Web app",
      apiNote: "Primarily a creator-facing web product for quick generation and trend-driven effects.",
      limits: "Great for speed and effect-driven work; less suited to long-form controlled production.",
      generalUseCases: ["Short social clips", "Image animation", "Creative effects and transformations", "Trend testing and rapid variants"],
      submodels: [
        model("Pika video tools", "Social motion", "Idea-to-video and image animation tools built around fast creative effects and social-ready motion.", "Best for quick concept clips and short-form content experiments", "Medium", "Moderate")
      ]
    },
    {
      name: "Kling AI",
      company: "Kuaishou / Kling",
      updateLinks: [{"label": "Kling AI updates", "url": "https://klingai.com/global/news"}],
      group: "AI Video",
      kind: "Video and image generator",
      website: "https://kling.ai/",
      bestFor: "High-realism video, image-to-video, motion control, character consistency, and longer creative sequences",
      strengths: ["Realism", "4K", "Motion control", "Characters"],
      api: "Public API / web app",
      apiNote: "Kling provides a creative studio and API platform for video, image, sound, and effects workflows.",
      limits: "Regional access and billing can vary; commercial workflows need rights review.",
      generalUseCases: ["Photoreal text-to-video and image-to-video", "Character and product motion", "Storyboarded visual sequences", "Effects and sound-enhanced clips"],
      submodels: [
        model("Kling Video 3.0", "Native 4K", "Kling's video model line — a 2026 text-to-video arena leader — with cinematic 4K, motion control, and a multi-shot storyboard mode with native audio sync across cuts.", "Best for photoreal motion, controlled shots, and higher-end visual output", "High", "Heavy")
      ]
    },
    {
      name: "Seedance",
      company: "ByteDance",
      updateLinks: [{"label": "Seedance 2.5 on Dreamina", "url": "https://dreamina.capcut.com/seedance/seedance-2-5"}],
      group: "AI Video",
      kind: "Video generator",
      website: "https://dreamina.capcut.com/",
      bestFor: "Long single-take clips, multi-reference direction, shot-by-shot control, and video with native audio",
      strengths: ["30s clips", "Shot control", "References", "Audio"],
      api: "Public API / web app",
      apiNote: "Available in Dreamina / CapCut and third-party studios; the API is on BytePlus ModelArk (not offered in the US).",
      limits: "API output is capped below the consumer app's resolution; regional availability varies and commercial use needs rights review.",
      generalUseCases: ["30-second one-take clips", "Directing each shot to the second", "Reference-driven scenes from images, video, and audio", "Ads, trailers, and social video with sound"],
      submodels: [
        model("Seedance 2.5", "Latest", "ByteDance's newest video model (mid-2026): native 30-second clips in one pass (up from 15s), up to 50 image/video/audio references, and co-generated audio.", "Best for long single takes and precisely directed multi-shot clips", "High", "Heavy"),
        model("Seedance 2.0", "Versatile", "Previous Seedance flagship with director-level control over camera, shots, and references.", "Best for controlled cinematic clips and multi-reference scenes", "High", "Heavy"),
        model("Seedance 2.0 Fast", "Fast", "Faster, cheaper Seedance 2.0 variant that keeps director-level control.", "Best for quick drafts, iterations, and high-volume social clips", "Medium", "Moderate")
      ]
    },
    {
      name: "Hailuo AI",
      company: "MiniMax",
      updateLinks: [{"label": "Hailuo AI", "url": "https://hailuoai.video/"}],
      group: "AI Video",
      kind: "Video and media agent",
      website: "https://hailuoai.video/",
      bestFor: "Creator-friendly text-to-video, image-to-video, meme formats, and fast online clips",
      strengths: ["Templates", "Creators", "Image-to-video", "Memes"],
      api: "Web app / model API",
      apiNote: "Hailuo is MiniMax's creator video surface; MiniMax also exposes multimodal model capabilities.",
      limits: "Template-heavy outputs can feel trend-driven; rights and likeness use require care.",
      generalUseCases: ["Photo-to-video templates", "Short social videos and memes", "Fast idea testing", "Creator content variants"],
      submodels: [
        model("Hailuo media tools", "Creator video", "MiniMax video tools for turning text or photos into short creator-friendly clips and effects.", "Best for fast social assets and photo animation", "Medium", "Moderate")
      ]
    },
    {
      name: "Adobe Firefly Video",
      company: "Adobe",
      updateLinks: [{"label": "Adobe Firefly release notes", "url": "https://helpx.adobe.com/firefly/release-note/release-notes-firefly.html"}],
      group: "AI Video",
      kind: "Creative suite video generator",
      website: "https://firefly.adobe.com/",
      bestFor: "Commercially oriented creative work, product shots, B-roll, and Adobe workflow integration",
      strengths: ["Commercial", "Adobe", "B-roll", "Design"],
      api: "Web app / Adobe APIs",
      apiNote: "Firefly brings Adobe and partner generative models into a single creative workspace.",
      limits: "Best value comes if you already work inside the Adobe ecosystem.",
      generalUseCases: ["Product shots and B-roll clips", "Campaign visuals", "Design-to-video workflows", "Commercial creative drafts"],
      submodels: [
        model("Firefly video generator", "Commercial studio", "Adobe's generative video workspace for creating video from text prompts or images with creative-suite integration.", "Best for brand-safe creative drafts and Adobe-centered workflows", "Subscription / tiered", "Moderate to heavy")
      ]
    },
    {
      name: "Krea",
      company: "Krea",
      updateLinks: [{"label": "Krea updates", "url": "https://www.krea.ai/blog"}],
      group: "AI Video",
      kind: "Creative model hub",
      website: "https://www.krea.ai/video",
      bestFor: "Trying multiple video models in one place, comparing outputs, and refining image/video assets",
      strengths: ["Model hub", "Compare", "Images", "Video"],
      api: "Web app",
      apiNote: "Krea aggregates multiple creative models and video workflows in one app surface.",
      limits: "Model availability can change; output rights and cost depend on the selected model.",
      generalUseCases: ["Comparing Veo, Kling, Hailuo, Runway, and other models", "Text-to-video and image-to-video tests", "Creative enhancement and upscaling", "Rapid visual exploration"],
      submodels: [
        model("Krea video", "Model hub", "A video generation workspace for testing multiple current video models and refining creative outputs.", "Best for side-by-side model exploration and quick creative comparison", "Medium", "Moderate")
      ]
    },
    {
      name: "HeyGen",
      company: "HeyGen",
      updateLinks: [{"label": "HeyGen changelog", "url": "https://docs.heygen.com/changelog"}],
      group: "AI Video",
      kind: "Avatar and business video",
      website: "https://www.heygen.com/",
      bestFor: "Avatar videos, narration, video translation, training, sales, and social explainers",
      strengths: ["Avatars", "Voice", "Translation", "Business"],
      api: "Public API / web app",
      apiNote: "HeyGen is strongest for avatar-led and business video workflows with voice, captions, and templates.",
      limits: "Less focused on cinematic scene generation than Runway, Veo, Kling, or Sora.",
      generalUseCases: ["Avatar explainers and training videos", "Video translation and localization", "Sales and product walkthroughs", "Short narrated social content"],
      submodels: [
        model("HeyGen avatar video", "Business video", "AI video tools for avatars, narration, captions, translation, and branded explainers.", "Best for presenter-led business videos and localization", "Subscription / tiered", "Moderate")
      ]
    },
    {
      name: "Synthesia",
      company: "Synthesia",
      updateLinks: [{"label": "Synthesia updates", "url": "https://www.synthesia.io/post"}],
      group: "AI Video",
      kind: "Enterprise avatar platform",
      website: "https://www.synthesia.io/",
      bestFor: "Corporate training, internal communications, localization, and scalable presenter videos",
      strengths: ["Enterprise", "Avatars", "Training", "Localization"],
      api: "Enterprise API / web app",
      apiNote: "Synthesia is oriented around enterprise video creation, governance, templates, and localization.",
      limits: "Best for structured presenter content, not open-ended cinematic generation.",
      generalUseCases: ["Training and enablement videos", "Internal announcements", "Localized presenter content", "Enterprise template workflows"],
      submodels: [
        model("Synthesia AI video", "Enterprise avatar", "Business video platform for creating professional avatar videos without cameras, studios, or actors.", "Best for repeatable corporate video production", "Bundled / enterprise", "Moderate")
      ]
    },
    {
      name: "InVideo",
      company: "InVideo",
      updateLinks: [{"label": "InVideo blog", "url": "https://invideo.io/blog/"}],
      group: "AI Video",
      kind: "AI video agent",
      website: "https://invideo.io/",
      bestFor: "Longer marketing videos, scripts, ads, storyboards, and agent-assisted production",
      strengths: ["Agentic", "Marketing", "Storyboards", "Ads"],
      api: "Web app",
      apiNote: "InVideo is positioned as an AI video agent for turning briefs into videos and production assets.",
      limits: "Generated videos often need brand review, fact checking, and final human edit passes.",
      generalUseCases: ["Marketing videos and ads", "Script-to-video workflows", "Storyboards and production decks", "Social content batches"],
      submodels: [
        model("InVideo Agent One", "Video agent", "Agentic video creation workflow that helps generate scripts, storyboards, ads, and production assets.", "Best for marketing teams and longer video drafts", "Subscription / tiered", "Moderate to heavy")
      ]
    },

    // ----------------------------------------------------------- Coding Agents
    {
      name: "Claude Code",
      company: "Anthropic",
      updateLinks: [{"label": "Claude Code release notes", "url": "https://docs.anthropic.com/en/docs/claude-code/release-notes"}],
      website: "https://www.anthropic.com/claude-code",
      group: "Coding Agents",
      kind: "Terminal coding agent",
      bestFor: "Long coding sessions, refactors, repo reasoning, and implementation loops",
      strengths: ["Repo reasoning", "Refactors", "Testing", "Agentic"],
      api: "Via Anthropic API",
      apiNote: "Runs on Claude models; programmable through the Claude Agent SDK.",
      limits: "Token usage adds up on big repos; needs scoped permissions.",
      generalUseCases: ["Reading, editing, and testing across a codebase", "Large multi-file refactors", "Implementing features end to end", "Debugging and iterating in the terminal"],
      submodels: [
        model("Claude Code CLI", "Terminal agent", "Agentic coding workflow for reading, editing, testing, and iterating across a codebase from the terminal.", "Best for long coding sessions, refactors, and repo reasoning", "Medium", "Moderate to heavy")
      ]
    },
    {
      name: "OpenAI Codex CLI",
      company: "OpenAI",
      updateLinks: [{"label": "Codex releases", "url": "https://github.com/openai/codex/releases"}],
      website: "https://github.com/openai/codex",
      group: "Coding Agents",
      kind: "Terminal coding agent",
      bestFor: "Repo audits, bug fixes, code generation, and terminal-first development",
      strengths: ["Local repo", "Bug fixes", "Codegen", "Terminal"],
      api: "Via OpenAI API",
      apiNote: "Backed by GPT coding models; extensible with local skills/plugins.",
      limits: "Quality and cost track the underlying GPT tier you select.",
      generalUseCases: ["Local terminal code changes", "Repo audits and bug fixes", "Code generation in a chosen directory", "Running and verifying changes"],
      submodels: [
        model("Codex CLI", "Terminal agent", "Local terminal coding agent that can read, change, and run code in a selected directory.", "Best for repo audits, bug fixes, and terminal-first development", "Medium", "Moderate")
      ]
    },
    {
      name: "Cursor / Windsurf",
      company: "Anysphere / Codeium",
      updateLinks: [{"label": "Cursor changelog", "url": "https://cursor.com/changelog"}, {"label": "Windsurf changelog", "url": "https://windsurf.com/changelog"}],
      website: "https://cursor.com/",
      group: "Coding Agents",
      kind: "Agent IDE",
      bestFor: "Interactive coding, refactors, and local code understanding inside an editor",
      strengths: ["IDE-native", "Multi-file", "Inline edits", "Context"],
      api: "Bring your own key",
      apiNote: "IDE layer over multiple model providers; configure your own API keys.",
      limits: "Subscription for premium models; quality depends on model choice.",
      generalUseCases: ["Editing files with full project context", "Interactive refactors", "Inline code generation and chat", "Running workflows close to the code"],
      submodels: [
        model("Cursor / Windsurf / Continue", "Agent IDE", "IDE-native agents for reading projects, editing files, and running workflows close to the code.", "Best for interactive coding, refactors, and local code understanding", "Medium", "Moderate")
      ]
    },
    {
      name: "Aider",
      company: "Open source",
      updateLinks: [{"label": "Aider release history", "url": "https://aider.chat/HISTORY.html"}],
      website: "https://aider.chat/",
      group: "Coding Agents",
      kind: "CLI pair programmer",
      bestFor: "Small patches, terminal coding, and diff-driven work",
      strengths: ["Git-aware", "Diff edits", "Lightweight", "Open source"],
      api: "Bring your own key",
      apiNote: "Open-source CLI that calls the model API of your choice.",
      limits: "Best for focused changes; less autonomous than full agent IDEs.",
      generalUseCases: ["Git-aware command-line edits", "Focused file changes and patches", "Diff-driven coding loops", "Terminal pair programming"],
      submodels: [
        model("Aider", "CLI pair programmer", "Git-aware command-line coding assistant for focused file changes and patch workflows.", "Best for small patches, terminal coding, and diff-driven work", "Low", "Light")
      ]
    },
    {
      name: "Gemini CLI / Code Assist",
      company: "Google",
      updateLinks: [{"label": "Gemini CLI releases", "url": "https://github.com/google-gemini/gemini-cli/releases"}, {"label": "Gemini Code Assist release notes", "url": "https://developers.google.com/gemini-code-assist/docs/release-notes"}],
      website: "https://cloud.google.com/products/gemini/code-assist",
      group: "Coding Agents",
      kind: "Developer assistant",
      bestFor: "Google-stack development, code help, and cloud-connected workflows",
      strengths: ["Google stack", "MCP config", "Open source", "Cloud"],
      api: "Via Google AI / Vertex",
      apiNote: "Open-source terminal agent with MCP server configuration via settings.",
      limits: "Most valuable inside the Google Cloud and Workspace ecosystem.",
      generalUseCases: ["Terminal coding with Gemini", "Cloud-connected developer workflows", "Configuring MCP tools in the CLI", "Google-stack development help"],
      submodels: [
        model("Gemini CLI / Code Assist", "Developer assistant", "Open-source terminal agent with MCP server configuration through settings.", "Best for Google-stack development and cloud-connected workflows", "Low", "Light to moderate")
      ]
    },

    // --------------------------------------------------------- Research Agents
    {
      name: "Perplexity",
      company: "Perplexity",
      updateLinks: [{"label": "Perplexity blog", "url": "https://www.perplexity.ai/hub/blog"}],
      website: "https://www.perplexity.ai/",
      group: "Research Agents",
      kind: "Search-first assistant",
      bestFor: "Cited research, current answers, discovery, model switching, and search-first work",
      strengths: ["Citations", "Search", "Current info", "Model choice"],
      api: "Public API (Sonar)",
      apiNote: "Sonar API for web-grounded, cited answers; app lets you switch models.",
      limits: "Answer quality depends on the chosen model and live source quality.",
      generalUseCases: ["Fast web research with sources", "Fact-checking and current-events answers", "Market and competitor scans", "Comparing answers across model families"],
      submodels: [
        model("Sonar", "Native search", "Perplexity search-first model line for web-grounded answers and cited retrieval.", "Best for fast cited web answers and discovery", "Medium", "Moderate"),
        model("Frontier model options", "Reasoning", "Inside Perplexity you can route to top OpenAI, Anthropic, or Google models for harder questions.", "Best for deep research and harder analytical questions", "High", "Heavy")
      ]
    },
    {
      name: "Deep Research modes",
      company: "OpenAI / Google / Anthropic",
      updateLinks: [{"label": "OpenAI model release notes", "url": "https://help.openai.com/en/articles/9624314-model-release-notes"}, {"label": "Anthropic release notes", "url": "https://docs.anthropic.com/en/release-notes/overview"}, {"label": "Gemini updates", "url": "https://ai.google.dev/gemini-api/docs/changelog"}],
      website: "https://chatgpt.com/",
      group: "Research Agents",
      kind: "Autonomous research agent",
      bestFor: "Multi-step research that browses, reads many sources, and writes a cited report",
      strengths: ["Multi-step", "Browses sources", "Synthesis", "Cited"],
      api: "Via each provider",
      apiNote: "Agentic research modes built into ChatGPT, Gemini, and Claude.",
      limits: "Slow and token-heavy; can over-trust weak sources without review.",
      generalUseCases: ["Long, source-backed research reports", "Competitive and market landscape scans", "Literature and topic deep dives", "Synthesizing many documents at once"],
      submodels: [
        model("Deep Research agent", "Research agent", "Autonomous mode that plans, browses, reads, and synthesizes many sources into a cited report.", "Best for source-backed reports and complex research questions", "High", "Very heavy")
      ]
    },
    {
      name: "Microsoft 365 Researcher",
      company: "Microsoft",
      updateLinks: [{"label": "Microsoft 365 Copilot release notes", "url": "https://learn.microsoft.com/en-us/copilot/microsoft-365/release-notes"}],
      website: "https://www.microsoft.com/en-us/microsoft-365/copilot/researcher",
      group: "Research Agents",
      kind: "Enterprise research agent",
      bestFor: "Research grounded in both the web and your internal work files",
      strengths: ["Work data", "Web + internal", "Synthesis", "Enterprise"],
      api: "Enterprise only",
      apiNote: "Part of Microsoft 365 Copilot; no standalone public API.",
      limits: "Requires Copilot licensing and a Microsoft 365 tenant.",
      generalUseCases: ["Market research and synthesis", "Source-backed internal reports", "Combining web and company knowledge", "Strategy and analysis work"],
      submodels: [
        model("Researcher", "Deep research", "Research agent for gathering, analyzing, and summarizing information from web and work files.", "Best for market research, synthesis, and source-backed reports", "Bundled / enterprise", "Heavy")
      ]
    },

    // ---------------------------------------------------------- Browser Agents
    {
      name: "Agent-Browser",
      company: "Open tooling",
      updateLinks: [{"label": "Agent-Browser releases", "url": "https://github.com/browserbase/agent-browser/releases"}],
      website: "https://agent-browser.dev/",
      group: "Browser Agents",
      kind: "CLI browser tool",
      bestFor: "Form filling, clicking, browsing, and web automation with fewer tokens",
      strengths: ["Human-like", "Token-light", "Forms", "Clicking"],
      api: "Tool / library",
      apiNote: "CLI browser tool an agent drives; pairs with any model backend.",
      limits: "Logged-in sessions are high-trust; scope automation carefully.",
      generalUseCases: ["Filling and submitting web forms", "Clicking through multi-step flows", "Lightweight web automation", "Human-like browsing for agents"],
      submodels: [
        model("Agent-Browser", "Browser tool", "CLI browser tool for human-like web interaction with fewer tokens.", "Best for form filling, clicking, browsing, and web automation", "Low", "Light")
      ]
    },
    {
      name: "Browser / Playwright MCP",
      company: "Microsoft / OSS",
      updateLinks: [{"label": "Playwright releases", "url": "https://github.com/microsoft/playwright/releases"}, {"label": "Playwright MCP releases", "url": "https://github.com/microsoft/playwright-mcp/releases"}],
      website: "https://github.com/microsoft/playwright-mcp",
      group: "Browser Agents",
      kind: "Browser automation connector",
      bestFor: "Frontend QA, web automation, and browser control via MCP",
      strengths: ["Automation", "QA", "MCP", "Deterministic"],
      api: "MCP connector",
      apiNote: "Exposes browser control to any MCP-compatible agent.",
      limits: "Needs a managed browser context; flaky sites still break flows.",
      generalUseCases: ["Driving browsers to click, type, and navigate", "Filling forms and testing pages", "Inspecting UI behavior", "End-to-end frontend QA"],
      submodels: [
        model("Browser / Playwright MCP", "Browser automation", "Lets agents control browsers, click buttons, fill forms, test pages, and inspect UI behavior.", "Best for frontend QA, web automation, and browser control", "Free / open", "Light")
      ]
    },
    {
      name: "Computer-use agents",
      company: "OpenAI / Anthropic",
      updateLinks: [{"label": "OpenAI model release notes", "url": "https://help.openai.com/en/articles/9624314-model-release-notes"}, {"label": "Anthropic release notes", "url": "https://docs.anthropic.com/en/release-notes/overview"}],
      website: "https://developers.openai.com/api/docs/guides/tools-computer-use",
      group: "Browser Agents",
      kind: "Screen + browser control",
      bestFor: "Operating a browser or desktop visually, like a person, for end-to-end tasks",
      strengths: ["Vision", "Clicks UI", "End-to-end", "General"],
      api: "Via each provider",
      apiNote: "Computer-use / operator capabilities exposed through provider APIs.",
      limits: "Slower and error-prone on complex UIs; needs guardrails and review.",
      generalUseCases: ["Operating web apps without an API", "Multi-step booking and checkout flows", "Visual UI navigation", "Automating tasks across real software"],
      submodels: [
        model("Computer / browser use", "UI agent", "Vision-driven agent that controls a browser or desktop by reading the screen and clicking like a user.", "Best for tasks where no API exists and the UI must be driven directly", "High", "Very heavy")
      ]
    },

    // -------------------------------------------------------- Automation Agents
    {
      name: "n8n AI workflows",
      company: "n8n",
      updateLinks: [{"label": "n8n release notes", "url": "https://docs.n8n.io/release-notes/"}],
      website: "https://n8n.io/",
      group: "Automation Agents",
      kind: "Workflow automation builder",
      bestFor: "Scheduled tasks and backend automations that chain AI with apps and APIs",
      strengths: ["Visual", "Integrations", "Webhooks", "Self-host"],
      api: "Self-host / cloud",
      apiNote: "Connects AI calls with APIs, databases, email, and webhooks; self-hostable.",
      limits: "Complex flows get hard to debug; you own hosting if self-managed.",
      generalUseCases: ["Scheduled and event-driven automations", "Connecting AI to apps and databases", "Webhook and email workflows", "Backend glue between services"],
      submodels: [
        model("n8n AI workflows", "Automation builder", "Visual workflow automation connecting AI calls with APIs, databases, email, webhooks, and apps.", "Best for scheduled tasks and backend automations", "Low", "Light")
      ]
    },
    {
      name: "LangGraph / LangChain",
      company: "LangChain",
      updateLinks: [{"label": "LangGraph changelog", "url": "https://changelog.langchain.com/?category=langgraph"}, {"label": "LangChain changelog", "url": "https://changelog.langchain.com/"}],
      website: "https://www.langchain.com/langgraph",
      group: "Automation Agents",
      kind: "Agent framework",
      bestFor: "Production agent apps with multi-step logic, tool calls, and memory flows",
      strengths: ["Multi-step", "Tool calls", "Memory", "Graphs"],
      api: "Library / SDK",
      apiNote: "Code frameworks for graph-based agent workflows over any model API.",
      limits: "Abstraction overhead; you maintain the orchestration code.",
      generalUseCases: ["Multi-step agents and tool calling", "Graph-based workflow logic", "Memory and state flows", "Production agent applications"],
      submodels: [
        model("LangGraph / LangChain", "Agent framework", "Frameworks for multi-step agents, tool calls, memory flows, and graph-based workflows.", "Best for production agent apps and workflow logic", "Free / open", "Light")
      ]
    },
    {
      name: "Copilot Studio agents",
      company: "Microsoft",
      updateLinks: [{"label": "Copilot Studio release planner", "url": "https://learn.microsoft.com/en-us/microsoft-copilot-studio/release-plan/"}],
      website: "https://www.microsoft.com/en-us/microsoft-copilot/microsoft-copilot-studio",
      group: "Automation Agents",
      kind: "Enterprise agent builder",
      bestFor: "Internal support, approvals, and workflow automation across enterprise systems",
      strengths: ["Enterprise", "Connectors", "Low-code", "Governed"],
      api: "Enterprise only",
      apiNote: "Builds governed agents that connect to internal tools and Microsoft Graph.",
      limits: "Tied to Microsoft licensing; less flexible than code frameworks.",
      generalUseCases: ["Custom internal support agents", "Approvals and operations automation", "Connecting agents to enterprise systems", "Governed workflow automation"],
      submodels: [
        model("Copilot Studio agents", "Custom agents", "Custom enterprise agents that connect to internal tools, systems, and workflows.", "Best for operations, approvals, and internal support automation", "Enterprise variable", "Variable")
      ]
    },
    {
      name: "Compose.ai",
      company: "Compose.ai",
      updateLinks: [{"label": "Compose AI updates", "url": "https://www.compose.ai/blog"}],
      website: "https://www.compose.ai/",
      group: "Automation Agents",
      kind: "Email assistant",
      bestFor: "Email drafting, reply acceleration, and outreach inside your inbox",
      strengths: ["Email", "Autocomplete", "Fast replies", "Inbox-native"],
      api: "App / extension",
      apiNote: "Browser extension; no developer API.",
      limits: "Scoped to email writing rather than general automation.",
      generalUseCases: ["Writing follow-up emails faster", "Reply acceleration in the inbox", "Outreach drafting", "Repetitive email automation"],
      submodels: [
        model("Compose.ai", "Email assistant", "Speeds up writing follow-up emails directly inside your inbox.", "Best for email drafting, reply acceleration, and outreach", "Low", "Light")
      ]
    },
    {
      name: "Otter.ai",
      company: "Otter",
      updateLinks: [{"label": "Otter updates", "url": "https://otter.ai/blog"}],
      website: "https://otter.ai/",
      group: "Automation Agents",
      kind: "Meeting notes automation",
      bestFor: "Meeting summaries, notes, and action items captured automatically",
      strengths: ["Transcription", "Summaries", "Action items", "Live"],
      api: "App + API",
      apiNote: "Records, transcribes, and summarizes meetings; integrations available.",
      limits: "Accuracy drops with crosstalk, accents, and poor audio.",
      generalUseCases: ["Automatic meeting recording and transcription", "Meeting summaries and notes", "Action-item capture", "Searchable meeting history"],
      submodels: [
        model("Otter.ai", "Meeting notes", "Automatically records, transcribes, and summarizes meetings.", "Best for meeting summaries, notes, and action items", "Low", "Light")
      ]
    },

    // --------------------------------------------------------------- CLI Agents
    {
      name: "Railway CLI",
      company: "Railway",
      updateLinks: [{"label": "Railway changelog", "url": "https://railway.com/changelog"}],
      website: "https://docs.railway.com/reference/cli-api",
      group: "CLI Agents",
      kind: "Deploy CLI",
      bestFor: "Backend/frontend deployment and project operations from the terminal",
      strengths: ["Deploy", "Env vars", "Logs", "Services"],
      api: "CLI + API",
      apiNote: "Command-line tool plus a project API for automation.",
      limits: "Scoped to the Railway platform.",
      generalUseCases: ["Deploying and managing apps", "Managing services and env vars", "Tailing logs", "Scripting project operations"],
      submodels: [
        model("Railway CLI", "Deploy CLI", "Command-line tool for deploying and managing apps, services, env vars, and logs on Railway.", "Best for backend/frontend deployment and project operations", "Free / open", "Light")
      ]
    },
    {
      name: "Vercel CLI",
      company: "Vercel",
      updateLinks: [{"label": "Vercel changelog", "url": "https://vercel.com/changelog"}],
      website: "https://vercel.com/docs/cli",
      group: "CLI Agents",
      kind: "Frontend deploy CLI",
      bestFor: "React/Next.js deployments and preview environments",
      strengths: ["Frontend", "Previews", "Serverless", "Fast"],
      api: "CLI + API",
      apiNote: "Deploys apps and serverless functions; REST API for automation.",
      limits: "Best fit for frontend and serverless workloads.",
      generalUseCases: ["Deploying frontend apps", "Preview deployments", "Serverless functions", "CI/CD scripting"],
      submodels: [
        model("Vercel CLI", "Frontend deploy CLI", "Deploys frontend apps and serverless functions from the terminal.", "Best for React/Next.js deployments and previews", "Free / open", "Light")
      ]
    },
    {
      name: "GitHub CLI",
      company: "GitHub",
      updateLinks: [{"label": "GitHub CLI releases", "url": "https://github.com/cli/cli/releases"}],
      website: "https://cli.github.com/",
      group: "CLI Agents",
      kind: "Repo operations CLI",
      bestFor: "PR workflows, issue management, and developer automation",
      strengths: ["PRs", "Issues", "Actions", "Auth"],
      api: "CLI + REST/GraphQL",
      apiNote: "Manages repos from the terminal; backed by the GitHub API.",
      limits: "Requires auth and appropriate repo permissions.",
      generalUseCases: ["Managing pull requests", "Issue triage and management", "Running and inspecting Actions", "Developer automation scripts"],
      submodels: [
        model("GitHub CLI", "Repo operations CLI", "Manages repos, issues, pull requests, auth, and GitHub Actions from the terminal.", "Best for PR workflows, issue management, and developer automation", "Free / open", "Light")
      ]
    },

    // ------------------------------------------------------- MCP-Compatible Tools
    {
      name: "Model Context Protocol",
      company: "Open standard",
      updateLinks: [{"label": "MCP releases", "url": "https://github.com/modelcontextprotocol/specification/releases"}],
      website: "https://modelcontextprotocol.io/",
      group: "MCP-Compatible Tools",
      kind: "Tool connection standard",
      bestFor: "Safe, structured tool and data access for agents",
      strengths: ["Standard", "Tools", "Data", "Interoperable"],
      api: "Open protocol",
      apiNote: "A shared standard so agents can connect to tools, files, DBs, and APIs.",
      limits: "Only as safe as the servers you trust; review permissions.",
      generalUseCases: ["Connecting agents to external tools", "Standardized data and file access", "Reusable connectors across agents", "Vetted tool integrations"],
      submodels: [
        model("MCP core + Registry", "Standard + discovery", "A standard way for agents to connect with tools, files, databases, browsers, APIs, and external systems, with a registry to discover vetted servers.", "Best for safe, structured tool and data access", "Free / open", "Very light")
      ]
    },
    {
      name: "Filesystem MCP",
      company: "OSS",
      updateLinks: [{"label": "Filesystem MCP server", "url": "https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem"}],
      website: "https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem",
      group: "MCP-Compatible Tools",
      kind: "Local file connector",
      bestFor: "Local projects, document automation, and controlled file edits",
      strengths: ["Files", "Scoped", "Local", "Safe"],
      api: "MCP connector",
      apiNote: "Reads, writes, and organizes files within allowed directories.",
      limits: "Scope tightly — broad filesystem access is risky.",
      generalUseCases: ["Reading and writing project files", "Document automation", "Controlled, scoped file edits", "Local knowledge workflows"],
      submodels: [
        model("Filesystem MCP", "File connector", "Allows an agent to read, write, and organize files within allowed directories.", "Best for local projects, document automation, and controlled file edits", "Free / open", "Very light")
      ]
    },
    {
      name: "GitHub MCP",
      company: "GitHub",
      updateLinks: [{"label": "GitHub MCP Server releases", "url": "https://github.com/github/github-mcp-server/releases"}],
      website: "https://github.com/github/github-mcp-server",
      group: "MCP-Compatible Tools",
      kind: "Repository connector",
      bestFor: "Codebase automation, issue triage, and PR review",
      strengths: ["Repos", "Issues", "PRs", "Context"],
      api: "MCP connector",
      apiNote: "Lets agents inspect repos, issues, PRs, commits, and project context.",
      limits: "Grant least-privilege repo scopes only.",
      generalUseCases: ["Inspecting repos and project context", "Issue triage", "PR review and automation", "Codebase reasoning over GitHub data"],
      submodels: [
        model("GitHub MCP", "Repo connector", "Lets agents inspect repos, issues, pull requests, commits, and project context.", "Best for codebase automation, issue triage, and PR review", "Free / open", "Very light")
      ]
    },
    {
      name: "Database MCP",
      company: "OSS",
      updateLinks: [{"label": "MCP servers", "url": "https://github.com/modelcontextprotocol/servers"}],
      website: "https://github.com/modelcontextprotocol/servers",
      group: "MCP-Compatible Tools",
      kind: "Data connector",
      bestFor: "Analytics dashboards, admin tools, and backend inspection",
      strengths: ["SQL", "Postgres", "Analytics", "Backend"],
      api: "MCP connector",
      apiNote: "Connects agents to Postgres, SQLite, and other structured systems.",
      limits: "Use read-only roles for safety; gate writes behind approval.",
      generalUseCases: ["Querying databases for insights", "Building admin and analytics tools", "Backend inspection", "Data-grounded agent answers"],
      submodels: [
        model("Database MCP", "Data connector", "Connects agents to databases like Postgres, SQLite, or other structured systems.", "Best for analytics dashboards, admin tools, and backend inspection", "Free / open", "Light")
      ]
    },
    {
      name: "Claude Agent SDK",
      company: "Anthropic",
      updateLinks: [{"label": "Claude Agent SDK docs", "url": "https://docs.anthropic.com/en/docs/claude-code/sdk"}],
      website: "https://docs.anthropic.com/en/docs/claude-code/sdk",
      group: "MCP-Compatible Tools",
      kind: "Programmable agent SDK",
      bestFor: "Custom agent apps, code agents, and tool orchestration",
      strengths: ["Programmable", "Tools", "Loops", "MCP-native"],
      api: "SDK + API",
      apiNote: "Build agents that read files, run commands, search, edit code, and loop.",
      limits: "You design the guardrails, retries, and cost controls.",
      generalUseCases: ["Building custom agent applications", "Code agents and tool orchestration", "Looping multi-step tasks", "Wiring MCP tools into agents"],
      submodels: [
        model("Claude Agent SDK", "Agent SDK", "SDK for agents that can read files, run commands, search the web, edit code, and loop through tasks.", "Best for custom agent apps, code agents, and tool orchestration", "Medium", "Moderate")
      ]
    },
    {
      name: "Agent infrastructure",
      company: "Community",
      updateLinks: [{"label": "OpenAI Agents SDK releases", "url": "https://github.com/openai/openai-agents-python/releases"}, {"label": "Anthropic release notes", "url": "https://docs.anthropic.com/en/release-notes/overview"}],
      website: "https://www.agentmail.to/",
      group: "MCP-Compatible Tools",
      kind: "Memory / email",
      bestFor: "Agent memory and programmatic email",
      strengths: ["Memory", "Email", "Retrieval"],
      api: "Tools / libraries",
      apiNote: "Building blocks like agent email and markdown memory search. Skill repositories now live under Skills & Plugins.",
      limits: "Mix-and-match maturity; vet each component before trusting it.",
      generalUseCases: ["Programmatic agent email (AgentMail)", "Local markdown memory and retrieval (QMD)", "Composing agent infrastructure"],
      submodels: [
        model("AgentMail", "Agent email", "Dedicated email client for agents to send and receive email programmatically.", "Best for agent outbound/inbound email workflows", "Low", "Light"),
        model("QMD", "Memory / retrieval", "Local hybrid search engine for markdown memory using keyword, vector, and reranking.", "Best for agent memory and local knowledge search", "Free / open", "Light")
      ]
    },

    // -------------------------------------------------------- Skills & Plugins
    {
      name: "Claude Code Skills",
      company: "Anthropic",
      updateLinks: [{"label": "Claude Code changelog", "url": "https://code.claude.com/docs/en/changelog"}, {"label": "anthropics/skills", "url": "https://github.com/anthropics/skills"}],
      website: "https://code.claude.com/docs/en/skills",
      group: "Skills & Plugins",
      kind: "Agent Skills (SKILL.md)",
      bestFor: "Packaging a repeatable workflow, house style, or checklist so Claude follows it every time",
      strengths: ["SKILL.md", "Reusable", "Shareable", "Auto-loaded"],
      api: "Claude Code + Agent SDK",
      apiNote: "A skill is a folder with a SKILL.md file (YAML frontmatter plus instructions, optionally scripts and reference files). Claude loads it when the task matches, or you invoke it with /skill-name.",
      limits: "A skill can run scripts and steer the agent: read third-party skills before installing them.",
      generalUseCases: ["Team workflows (deploys, reviews, releases) written once and reused", "House style for docs, decks, and reports", "Bundling helper scripts with the instructions that use them", "Sharing skills across a team through a repo"],
      submodels: [
        model("Agent Skills", "Skill format", "Folders with a SKILL.md that Claude Code discovers in the project, your user folder, or an installed plugin.", "Best for turning a repeated prompt or procedure into a one-word command", "Free / open", "Very light"),
        model("anthropics/skills", "Example library", "Anthropic's public repository of example Agent Skills, the skill spec, and a starter template. It can be added as a plugin marketplace.", "Best for starting points and seeing how good skills are written", "Free / open", "Very light")
      ]
    },
    {
      name: "Claude Code Plugins",
      company: "Anthropic",
      updateLinks: [{"label": "Claude Code changelog", "url": "https://code.claude.com/docs/en/changelog"}, {"label": "Install and manage plugins", "url": "https://code.claude.com/docs/en/discover-plugins"}],
      website: "https://code.claude.com/docs/en/plugins",
      group: "Skills & Plugins",
      kind: "Plugins + marketplaces",
      bestFor: "Installing a bundle of skills, agents, hooks, and MCP servers as one unit",
      strengths: ["Bundles", "Marketplaces", "Hooks", "MCP"],
      api: "Claude Code",
      apiNote: "A plugin is a directory of skills, agents, hooks, and MCP servers. Install with /plugin or claude plugin install, from a marketplace (a git repo listing plugins).",
      limits: "Plugins can add hooks and MCP servers that run code: install from marketplaces you trust.",
      generalUseCases: ["Rolling out the same tooling to every repo or teammate", "Adding MCP servers together with the skills that use them", "Running a private team marketplace", "Installing Anthropic's official plugins"],
      submodels: [
        model("Plugins", "Bundle format", "Skills, agents, hooks, and MCP servers packaged together and installed, updated, or removed as one unit.", "Best for sharing a complete setup rather than single skills", "Free / open", "Very light"),
        model("claude-plugins-official", "Official marketplace", "Anthropic-managed directory of Claude Code plugins, with Anthropic's own plugins and vetted third-party ones.", "Best for finding plugins that have been reviewed", "Free / open", "Very light", [{"label": "claude-plugins-official", "url": "https://github.com/anthropics/claude-plugins-official"}])
      ]
    },
    {
      name: "Codex skills",
      company: "OpenAI",
      updateLinks: [{"label": "Codex releases", "url": "https://github.com/openai/codex/releases"}],
      website: "https://github.com/openai/codex",
      group: "Skills & Plugins",
      kind: "Codex CLI extensions",
      bestFor: "Reusable instructions and tools for OpenAI's Codex CLI",
      strengths: ["Codex", "Reusable", "Local", "Terminal"],
      api: "Codex CLI",
      apiNote: "Codex CLI can be extended with local skills and MCP servers; check the Codex docs for the current skill format.",
      limits: "Formats and install steps are still changing: check the release notes before relying on one.",
      generalUseCases: ["Repeating a repo procedure in Codex", "Giving Codex project-specific tools through MCP", "Keeping Codex and Claude Code workflows in step"],
      submodels: [
        model("Codex skills", "Skill format", "Local skills and MCP servers that extend what Codex CLI can do in a project.", "Best for teams that use Codex alongside other coding agents", "Free / open", "Very light")
      ]
    },
    {
      name: "Gemini CLI extensions",
      company: "Google",
      updateLinks: [{"label": "Gemini CLI releases", "url": "https://github.com/google-gemini/gemini-cli/releases"}],
      website: "https://github.com/google-gemini/gemini-cli",
      group: "Skills & Plugins",
      kind: "Gemini CLI extensions",
      bestFor: "Adding MCP servers, commands, and context to Gemini CLI as installable packages",
      strengths: ["Gemini", "MCP", "Commands", "Installable"],
      api: "Gemini CLI",
      apiNote: "Extensions package MCP servers, custom commands, and context files so Gemini CLI can install them in one step.",
      limits: "Extensions can run MCP servers locally: review them before installing.",
      generalUseCases: ["Connecting Gemini CLI to Google Cloud and other services", "Sharing custom commands with a team", "Bundling MCP servers with their instructions"],
      submodels: [
        model("Gemini CLI extensions", "Extension format", "Installable packages of MCP servers, commands, and context for Gemini CLI.", "Best for Google-stack terminal workflows", "Free / open", "Very light")
      ]
    },
    {
      name: "ClawHub",
      company: "OpenClaw community",
      group: "Skills & Plugins",
      kind: "Skill repository",
      bestFor: "Finding and installing community-built skills for OpenClaw agents",
      strengths: ["OpenClaw", "Community", "Discovery", "Skills"],
      api: "Skill registry",
      apiNote: "Repository for finding and installing community-built skills.",
      limits: "Community skills are unreviewed: read each one before giving it to an agent.",
      generalUseCases: ["Discovering skills for Penny and the specialists", "Installing community workflows", "Workflow setup for new agents"],
      submodels: [
        model("ClawHub", "Skill repository", "Repository for finding and installing community-built skills.", "Best for skill discovery and workflow setup", "Free / open", "Very light")
      ]
    },
    // ------------------------------------------------------------- Playgrounds
    {
      name: "Model playgrounds",
      company: "Google / OpenAI / Anthropic / Hugging Face",
      updateLinks: [{"label": "Google AI Studio", "url": "https://aistudio.google.com/"}, {"label": "OpenAI Playground", "url": "https://platform.openai.com/playground"}, {"label": "Anthropic Console", "url": "https://console.anthropic.com/workbench"}],
      website: "https://aistudio.google.com/",
      group: "Playgrounds",
      kind: "Browser test benches",
      bestFor: "Trying models, prompts, and settings side by side before writing any code",
      strengths: ["No code", "Prompt testing", "Compare", "Export code"],
      api: "Web consoles",
      apiNote: "Each playground runs on its provider's API account and can export the prompt as ready-to-run code.",
      limits: "Usage bills as normal API calls (AI Studio has a free tier); each one only covers its own provider's models.",
      generalUseCases: ["Testing a prompt before building it in", "Comparing models and settings on the same input", "Tuning temperature, system prompts, and tools", "Getting starter code for an API call"],
      submodels: [
        model("Google AI Studio", "Free tier", "Google's browser playground for Gemini and Gemma models, with a free tier and one-click API keys.", "Best for trying Gemini 4 and Gemma 4 for free", "Free / open", "Light", [{"label": "Google AI Studio", "url": "https://aistudio.google.com/"}]),
        model("OpenAI Playground", "OpenAI models", "OpenAI's web console for testing GPT models, prompts, tools, and voice, billed to your API account.", "Best for tuning prompts before building on the OpenAI API", "Medium", "Variable", [{"label": "OpenAI Playground", "url": "https://platform.openai.com/playground"}]),
        model("Anthropic Console Workbench", "Claude models", "Anthropic's prompt workbench for testing Claude models, comparing outputs, and generating API code.", "Best for drafting and evaluating Claude prompts", "Medium", "Variable", [{"label": "Anthropic Console", "url": "https://console.anthropic.com/workbench"}]),
        model("Hugging Face Inference Playground", "Open models", "Browser playground for chatting with open models hosted on Hugging Face, including Gemma, Qwen, and Llama.", "Best for trying open-weight models without hosting them", "Free / open", "Light", [{"label": "Hugging Face Playground", "url": "https://huggingface.co/playground"}])
      ]
    },

    // -------------------------------------------------------------- Benchmarks
    {
      name: "Benchmarks & leaderboards",
      company: "Independent",
      updateLinks: [{"label": "Arena leaderboard", "url": "https://lmarena.ai/leaderboard"}, {"label": "Artificial Analysis", "url": "https://artificialanalysis.ai/"}, {"label": "SWE-bench", "url": "https://www.swebench.com/"}],
      website: "https://artificialanalysis.ai/",
      group: "Benchmarks",
      kind: "Model comparison sources",
      bestFor: "Checking how models compare on quality, coding, speed, and price before you pick one",
      strengths: ["Rankings", "Coding scores", "Price / speed", "Trends"],
      api: "Public websites",
      apiNote: "Free to browse; scores update as new models are tested.",
      limits: "Rankings disagree and change weekly; no single model wins every test, so compare a few sources for your task.",
      generalUseCases: ["Picking a model for a task", "Comparing price and speed", "Checking coding-agent reliability", "Tracking which models are improving"],
      submodels: [
        model("Arena", "Human votes", "Formerly LMArena / Chatbot Arena: ranks models by blind head-to-head votes from users, with separate boards for text, coding, vision, and more.", "Best for overall feel and everyday chat quality", "Free / open", "Very light", [{"label": "Arena leaderboard", "url": "https://lmarena.ai/leaderboard"}]),
        model("Artificial Analysis", "Quality, price, speed", "Independent scores on a fixed set of tests, side by side with price per token and output speed for each provider.", "Best for weighing quality against cost and latency", "Free / open", "Very light", [{"label": "Artificial Analysis", "url": "https://artificialanalysis.ai/"}]),
        model("SWE-bench Verified", "Coding agents", "Measures whether a model or agent can fix real GitHub issues; the standard score for coding agents.", "Best for comparing coding models and agents", "Free / open", "Very light", [{"label": "SWE-bench", "url": "https://www.swebench.com/"}]),
        model("LiveBench", "Fresh questions", "Benchmark that keeps adding new questions so models cannot have memorized them, across math, coding, reasoning, and language.", "Best for scores that resist training-data contamination", "Free / open", "Very light", [{"label": "LiveBench", "url": "https://livebench.ai/"}]),
        model("Epoch AI Benchmarking Hub", "Trends", "Research group's hub that runs and collects benchmark results over time across many models.", "Best for long-term trends and research-grade comparisons", "Free / open", "Very light", [{"label": "Epoch AI benchmarks", "url": "https://epoch.ai/benchmarks"}])
      ]
    }
  ];

  const categoryOrder = [
    "Chatbots",
    "AI Video",
    "Coding Agents",
    "Research Agents",
    "Browser Agents",
    "Automation Agents",
    "CLI Agents",
    "MCP-Compatible Tools",
    "Skills & Plugins",
    "Playgrounds",
    "Benchmarks"
  ];

  const categoryCopy = {
    "Chatbots": "General-purpose conversational assistants and the model families that power them.",
    "AI Video": "Creative video, image-to-video, avatar, and production tools for visual media workflows.",
    "Coding Agents": "Agents that read, write, run, test, and refactor code across a repo.",
    "Research Agents": "Search-first and deep-research agents that gather, cite, and synthesize information.",
    "Browser Agents": "Agents that drive a real browser — click, type, fill forms, and test UI.",
    "Automation Agents": "Workflow and automation builders that chain AI with apps, APIs, and schedules.",
    "CLI Agents": "Terminal-first tools for deploying, operating, and managing projects.",
    "MCP-Compatible Tools": "Model Context Protocol connectors and SDKs that give agents safe tool and data access.",
    "Skills & Plugins": "Reusable skills, plugins, and extensions that teach agents a workflow or bundle their tools, and the marketplaces to find them.",
    "Playgrounds": "Browser consoles for trying models and prompts side by side before you write code.",
    "Benchmarks": "Leaderboards and benchmark sites for comparing models on quality, coding, speed, and price."
  };

  // When the model data in the `ais` array above last changed (UTC). Do not
  // edit by hand: run `npm run stamp:ai` after changing any catalog entry. It
  // compares CATALOG_FINGERPRINT with the array and moves the time only when the
  // models changed, so a page load or redeploy never refreshes it.
  const CATALOG_UPDATED = "2026-12-11T16:28:38Z";
  const CATALOG_FINGERPRINT = "933aecfb54b19f39";

  // "2 Dec 2026, 01:20 UTC" — formatted in UTC so every reader sees the same stamp.
  function formatCatalogStamp(iso) {
    const t = new Date(iso);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const pad = n => String(n).padStart(2, "0");
    return `${t.getUTCDate()} ${months[t.getUTCMonth()]} ${t.getUTCFullYear()}, ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())} UTC`;
  }

  const costMap = { "Very low": 1, "Free / open": 1, "Low": 2, "Open weights": 2, "Medium": 3, "High": 4, "Subscription / tiered": 3, "Bundled / enterprise": 3, "Enterprise variable": 3 };
  const burnMap = { "Very light": 1, "Light": 2, "Light to moderate": 2.5, "Moderate": 3, "Moderate to heavy": 3.5, "Heavy": 4, "Very heavy": 5, "Opaque": 3, "Variable": 3 };
  const categoryFilters = ["All"].concat(categoryOrder);
  const VIEW_KEY = "ao-ai-landscape-view";
  const state = { view: savedView(), category: "All", query: "", openCards: new Set(), openRows: new Set(), expandedPlatforms: new Set(), collapsedGroups: new Set(), activeModels: {}, justOpened: null };
  let rendered = false;

  // Cards or a compact list of every model; remembered between visits.
  function savedView() {
    try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "cards"; } catch (error) { return "cards"; }
  }

  function model(name, badge, desc, use, cost, burn, updateLinks = []) {
    return { name, badge, desc, use, cost, burn, updateLinks };
  }


  function updateLinksFor(ai, active) {
    const links = (active.updateLinks && active.updateLinks.length) ? active.updateLinks : (ai.updateLinks || []);
    if (!links.length) return "";
    return `
      <div class="ai-update-links" aria-label="Update logs for ${esc(active.name)}">
        <span>Update logs</span>
        ${links.map(link => `<a class="ai-update-link" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.label || "Update log")}</a>`).join("")}
      </div>
    `;
  }

  const COST_MAX = 4;
  const BURN_MAX = 5;

  // A short monogram for a card's avatar tile: the initials of a multi-word
  // name, otherwise its first two letters.
  function monogram(name) {
    const words = String(name).replace(/[^A-Za-z0-9 ]+/g, " ").trim().split(/\s+/).filter(Boolean);
    if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
    const word = words[0] || "?";
    return word[0].toUpperCase() + (word[1] || "").toLowerCase();
  }

  // "OpenAI model family" already names OpenAI, so it is not repeated.
  function companyLine(ai) {
    return String(ai.kind || "").toLowerCase().includes(String(ai.company).toLowerCase())
      ? ai.kind
      : `${ai.company} · ${ai.kind}`;
  }

  // A tier as a row of filled segments, with its label beside it.
  function meter(label, value, max) {
    const filled = Math.max(1, Math.min(max, Math.round(value)));
    return `<span class="ai-meter" aria-hidden="true">${Array.from({ length: max }, (_, i) => `<i class="${i < filled ? "on" : ""}"></i>`).join("")}</span><span class="ai-meter-label">${esc(label)}</span>`;
  }

  const ICONS = {
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
    cards: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>',
    list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/></svg>',
    external: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4"/></svg>'
  };

  function esc(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function filteredAis() {
    const q = state.query.trim().toLowerCase();
    return ais.filter(ai => {
      const categoryMatch = state.category === "All" || ai.group === state.category;
      const haystack = [
        ai.name,
        ai.company,
        ai.group,
        ai.kind,
        ai.website || "",
        ai.bestFor,
        ai.api,
        ai.apiNote,
        ai.limits,
        ...ai.strengths,
        ...ai.generalUseCases,
        ...ai.submodels.flatMap(m => [m.name, m.badge, m.desc, m.use, m.cost, m.burn])
      ].join(" ").toLowerCase();
      return categoryMatch && (!q || haystack.includes(q));
    });
  }

  function graphData() {
    return filteredAis().flatMap(ai => ai.submodels.map(m => ({
      platform: ai.name,
      name: m.name,
      cost: costMap[m.cost] || 3,
      burn: burnMap[m.burn] || 3,
      costLabel: m.cost,
      burnLabel: m.burn
    })));
  }


  function render() {
    const root = document.getElementById("ai-landscape-root");
    if (!root) return;
    const list = filteredAis();
    root.innerHTML = `
      <div class="ai-shell">
        <header class="ai-header">
          <div class="ai-header-main">
            <div class="ai-kicker">Agent Office · Model &amp; agent catalog</div>
            <h1 class="ai-title">AI Models</h1>
            <p class="ai-updated">Models last changed <time datetime="${CATALOG_UPDATED}">${formatCatalogStamp(CATALOG_UPDATED)}</time></p>
          </div>
        </header>

        <section class="ai-toolbar" aria-label="AI Models filters">
          <label class="ai-search-wrap">
            ${ICONS.search}
            <input id="ai-search" class="ai-search" type="search" value="${esc(state.query)}" placeholder="Search models, agents, cost, API, or use cases" aria-label="Search the catalog" />
          </label>
          <div class="ai-view-toggle" role="group" aria-label="Layout">
            ${["cards", "list"].map(view => `<button class="ai-seg ${state.view === view ? "active" : ""}" data-view="${view}" type="button" aria-pressed="${state.view === view ? "true" : "false"}">${ICONS[view]}<span>${view === "cards" ? "Cards" : "List"}</span></button>`).join("")}
          </div>
          <div class="ai-filter-row" role="group" aria-label="Category">${categoryFilters.map(cat => pill("category", cat, state.category === cat)).join("")}</div>
        </section>

        ${state.view === "list" ? listSection(list) : categoryGroupsSection(list)}
        ${matrixSection()}
        ${chartSection()}
      </div>
    `;
    state.justOpened = null;
    bindControls(root);
    rendered = true;
  }


  function pill(type, value, active) {
    const count = type === "category" ? (value === "All" ? ais.length : ais.filter(ai => ai.group === value).length) : null;
    return `<button class="ai-pill ${active ? "active" : ""}" data-${type}="${esc(value)}" type="button" aria-pressed="${active ? "true" : "false"}">${esc(value)}${count === null ? "" : `<span class="ai-pill-count">${count}</span>`}</button>`;
  }


  function categoryGroupsSection(list) {
    const groupsToShow = categoryOrder.filter(cat => list.some(ai => ai.group === cat));
    if (!groupsToShow.length) return emptyState();
    return groupsToShow.map(cat => categoryGroup(cat, list.filter(ai => ai.group === cat))).join("");
  }

  function emptyState() {
    return `<section class="ai-section ai-empty"><p class="ai-empty-title">No matches</p><p class="ai-section-copy">Nothing in the catalog matches the current search and category.</p></section>`;
  }


  // One row per model, across every platform that passes the filters.
  // One group per platform (ChatGPT, Claude, Gemini, ...), each listing its
  // models underneath. A group's header collapses or expands it.
  function listSection(list) {
    const platforms = categoryOrder.flatMap(cat => list.filter(ai => ai.group === cat));
    if (!platforms.length) return emptyState();
    const total = platforms.reduce((n, ai) => n + ai.submodels.length, 0);
    return `
      <section class="ai-section ai-list-section">
        <p class="ai-result-count">${total} model${total === 1 ? "" : "s"} across ${platforms.length} platform${platforms.length === 1 ? "" : "s"}</p>
        <div class="ai-list-scroll">
          <table class="ai-list">
            <thead><tr><th>Model</th><th>Tier</th><th>Cost</th><th>API burn</th></tr></thead>
            ${platforms.map(listGroup).join("")}
          </table>
        </div>
      </section>
    `;
  }

  function listGroup(ai) {
    // Platforms start collapsed; a search opens the ones it matches.
    const collapsed = !state.expandedPlatforms.has(ai.name) && !state.query.trim();
    const count = ai.submodels.length;
    return `
            <tbody class="ai-list-group${collapsed ? " collapsed" : ""}" data-list-group="${esc(ai.name)}">
              <tr class="ai-list-group-head">
                <th colspan="4" scope="rowgroup">
                  <div class="ai-list-group-bar">
                    <button class="ai-list-group-toggle" type="button" data-toggle-platform="${esc(ai.name)}" aria-expanded="${collapsed ? "false" : "true"}">
                      <span class="ai-list-chevron">${ICONS.chevron}</span>
                      <span class="ai-list-group-name">${esc(ai.name)}</span>
                      <span class="ai-list-group-meta">${esc(ai.company)} &middot; ${esc(ai.group)}</span>
                      <span class="ai-list-group-count">${count} model${count === 1 ? "" : "s"}</span>
                    </button>
                    ${ai.website ? `<a class="ai-list-group-link" href="${esc(ai.website)}" target="_blank" rel="noopener noreferrer">Website ${ICONS.external}</a>` : ""}
                  </div>
                </th>
              </tr>
              ${collapsed ? "" : ai.submodels.map(m => listRow(ai, m)).join("")}
            </tbody>`;
  }

  function listRow(ai, m) {
    const key = rowKey(ai, m);
    const open = state.openRows.has(key);
    return `
              <tr data-list-row="${esc(m.name)}" class="ai-list-row${open ? " open" : ""}" data-row-key="${esc(key)}">
                <td class="ai-list-model">
                  <button class="ai-list-toggle" type="button" data-toggle-row="${esc(key)}" aria-expanded="${open ? "true" : "false"}">
                    <span class="ai-list-chevron">${ICONS.chevron}</span>
                    <span class="ai-list-model-text">
                      <span class="ai-list-model-name">${esc(m.name)}</span>
                      <span class="ai-list-desc">${esc(m.desc)}</span>
                    </span>
                  </button>
                </td>
                <td class="ai-list-badge" data-label="Tier"><span class="ai-tag">${esc(m.badge)}</span></td>
                <td class="ai-list-tier" data-label="Cost">${meter(m.cost, costMap[m.cost] || 3, COST_MAX)}</td>
                <td class="ai-list-tier" data-label="API burn">${meter(m.burn, burnMap[m.burn] || 3, BURN_MAX)}</td>
              </tr>${open ? listDetailRow(ai, m) : ""}`;
  }

  function rowKey(ai, m) {
    return `${ai.name}::${m.name}`;
  }

  // What an opened list row shows underneath it: only what the row itself
  // does not already show (name, tier, cost and burn stay in the row).
  function listDetailRow(ai, m) {
    return `
              <tr class="ai-list-detail-row">
                <td colspan="4">
                  <div class="ai-list-detail">
                    <p class="ai-list-detail-desc">${esc(m.desc)}</p>
                    <dl class="ai-list-detail-facts">
                      <div><dt>Best for</dt><dd>${esc(m.use)}</dd></div>
                      <div><dt>API access</dt><dd>${esc(ai.api)} &middot; ${esc(ai.apiNote)}</dd></div>
                      <div><dt>Limits</dt><dd>${esc(ai.limits)}</dd></div>
                    </dl>
                    <div class="ai-list-detail-foot">
                      <div class="ai-tags">${ai.strengths.map(tag => `<span class="ai-tag">${esc(tag)}</span>`).join("")}</div>
                      ${updateLinksFor(ai, m)}
                      ${ai.website ? `<a class="ai-card-link" href="${esc(ai.website)}" target="_blank" rel="noopener noreferrer">Open website ${ICONS.external}</a>` : ""}
                    </div>
                  </div>
                </td>
              </tr>`;
  }

  function categoryGroup(cat, items) {
    const collapsed = state.collapsedGroups.has(cat);
    return `
      <section class="ai-cat-group ${collapsed ? "collapsed" : ""}" data-cat-group="${esc(cat)}">
        <button class="ai-cat-head" type="button" data-toggle-group="${esc(cat)}" aria-expanded="${collapsed ? "false" : "true"}">
          <span class="ai-chevron">${ICONS.chevron}</span>
          <div class="ai-cat-text">
            <h2 class="ai-cat-title">${esc(cat)}</h2>
            <p class="ai-cat-copy">${esc(categoryCopy[cat] || "")}</p>
          </div>
          <span class="ai-count">${items.length} ${items.length === 1 ? "entry" : "entries"}</span>
        </button>
        <div class="ai-cat-body">
          <div class="ai-grid">${items.map(aiCard).join("")}</div>
        </div>
      </section>
    `;
  }


  function aiCard(ai) {
    const open = state.openCards.has(ai.name);
    const activeName = state.activeModels[ai.name] || ai.submodels[0].name;
    const active = ai.submodels.find(m => m.name === activeName) || ai.submodels[0];
    const hasTabs = ai.submodels.length > 1;
    const count = ai.submodels.length;
    return `
      <article class="ai-card ${open ? "open" : ""}${open && state.justOpened === ai.name ? " ai-just-opened" : ""}" data-ai-card="${esc(ai.name)}">
        <button class="ai-card-button" type="button" data-toggle-card="${esc(ai.name)}" aria-expanded="${open ? "true" : "false"}">
          <div class="ai-card-top">
            <span class="ai-avatar" aria-hidden="true">${esc(monogram(ai.name))}</span>
            <div class="ai-card-id">
              <div class="ai-name">${esc(ai.name)}</div>
              <div class="ai-company">${esc(companyLine(ai))}</div>
            </div>
            <span class="ai-card-toggle" aria-hidden="true">${ICONS.chevron}</span>
          </div>
          <p class="ai-desc">${esc(ai.bestFor)}</p>
          <div class="ai-tags">
            <span class="ai-tag ai-tag-api">API: ${esc(ai.api)}</span>
            ${ai.strengths.map(tag => `<span class="ai-tag">${esc(tag)}</span>`).join("")}
          </div>
          <div class="ai-card-foot">
            <span>${count} model${count === 1 ? "" : "s"}</span>
            <span class="ai-card-cta">${open ? "Hide details" : "View details"}</span>
          </div>
        </button>
        <div class="ai-card-links">${updateLinksFor(ai, active)}</div>
        <div class="ai-card-body">
          ${hasTabs ? `<label class="ai-model-picker"><span>Model</span><span class="ai-model-select-wrap"><select class="ai-model-select" data-model-select="${esc(ai.name)}" aria-label="${esc(ai.name)} model">${ai.submodels.map(m => `<option value="${esc(m.name)}"${m.name === active.name ? " selected" : ""}>${esc(m.name)}</option>`).join("")}</select>${ICONS.chevron}</span></label>` : ""}
          <div class="ai-model-detail">
            <div class="ai-model-title"><span>${esc(active.name)}</span><span class="ai-model-badge">${esc(active.badge)}</span></div>
            <p class="ai-model-copy">${esc(active.desc)}</p>
            <div class="ai-metrics">
              <div class="ai-metric"><span>Token cost</span><div class="ai-metric-value">${meter(active.cost, costMap[active.cost] || 3, COST_MAX)}</div></div>
              <div class="ai-metric"><span>API burn</span><div class="ai-metric-value">${meter(active.burn, burnMap[active.burn] || 3, BURN_MAX)}</div></div>
            </div>
            <p class="ai-model-use"><span>Use case</span>${esc(active.use)}</p>
          </div>
          <dl class="ai-facts">
            <div><dt>API access</dt><dd>${esc(ai.api)}<span class="ai-api-note">${esc(ai.apiNote)}</span></dd></div>
            <div><dt>Limits</dt><dd>${esc(ai.limits)}</dd></div>
          </dl>
          <div class="ai-use-head">General use cases</div>
          <ul class="ai-use-list">${ai.generalUseCases.map(use => `<li>${esc(use)}</li>`).join("")}</ul>
          ${ai.website ? `<a class="ai-card-link" href="${esc(ai.website)}" target="_blank" rel="noopener noreferrer">Open website ${ICONS.external}</a>` : ""}
        </div>
      </article>
    `;
  }

  function matrixSection() {
    const rows = [
      ["Hard reasoning", "ChatGPT / Claude", "Gemini / Grok"],
      ["AI video generation", "Runway / Google Flow", "Kling / Seedance / Luma"],
      ["Coding agent", "Claude Code / Codex CLI", "Cursor / Aider"],
      ["Current web research", "Perplexity", "Deep Research modes"],
      ["Browser automation", "Playwright MCP / Agent-Browser", "Computer-use agents"],
      ["Workflow automation", "n8n / LangGraph", "Copilot Studio"],
      ["Deploy from terminal", "Railway / Vercel CLI", "GitHub CLI"],
      ["Safe tool access", "MCP connectors", "Claude Agent SDK"],
      ["Reusable skills / plugins", "Claude Code Skills / Plugins", "ClawHub / Codex skills"],
      ["Low-cost open model", "DeepSeek / Qwen", "Gemma / Mistral / Llama"],
      ["Try a model before coding", "Google AI Studio", "OpenAI Playground / Anthropic Workbench"],
      ["Compare models", "Arena / Artificial Analysis", "SWE-bench / LiveBench"]
    ];
    return `
      <section class="ai-section">
        <div class="ai-section-head">
          <div>
            <h2 class="ai-section-title">Quick recommendation matrix</h2>
            <p class="ai-section-copy">What to reach for, by job.</p>
          </div>
        </div>
        <div class="ai-panel ai-matrix-wrap">
          <table class="ai-matrix">
            <thead><tr><th>Need</th><th>Best pick</th><th>Strong alternative</th></tr></thead>
            <tbody>${rows.map(row => `<tr><td class="ai-matrix-need">${esc(row[0])}</td><td class="ai-matrix-pick">${esc(row[1])}</td><td class="ai-matrix-alt">${esc(row[2])}</td></tr>`).join("")}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  function chartSection() {
    // Cost and burn are coarse tiers, so dozens of models land on the same
    // spot. Fan the points that share a spot out in a small ring so each one
    // can be seen and hovered.
    const points = graphData();
    const byCell = new Map();
    points.forEach(point => {
      const key = `${point.cost}|${point.burn}`;
      if (!byCell.has(key)) byCell.set(key, []);
      byCell.get(key).push(point);
    });
    const dots = [...byCell.values()].flatMap(cell => cell.map((point, i) => {
      const ring = cell.length > 1 ? Math.min(7, 2 + cell.length * 0.45) : 0;
      const angle = (i / cell.length) * Math.PI * 2;
      const left = ((point.cost - 0.5) / 4) * 100 + Math.cos(angle) * ring * 0.6;
      const bottom = ((point.burn - 0.5) / 5) * 100 + Math.sin(angle) * ring;
      const label = `${point.name} / ${point.platform} / Cost: ${point.costLabel} / Burn: ${point.burnLabel}`;
      const flip = `${left > 55 ? " ai-dot-flip-x" : ""}${bottom > 65 ? " ai-dot-flip-y" : ""}`;
      return `<span class="ai-dot${flip}" tabindex="0" role="img" aria-label="${esc(label)}" style="left:${left.toFixed(2)}%; bottom:${bottom.toFixed(2)}%;" data-label="${esc(label)}"></span>`;
    })).join("");
    const xTicks = ["Very low", "Low", "Medium", "High"];
    const yTicks = ["Very light", "Light", "Moderate", "Heavy", "Very heavy"];
    return `
      <section class="ai-section">
        <div class="ai-section-head">
          <div>
            <h2 class="ai-section-title">API cost comparison</h2>
            <p class="ai-section-copy">Token cost against API burn for each model. Bottom-left is cheaper and lighter; top-right is expensive and heavy. Relative tiers, not billing quotes.</p>
          </div>
          <span class="ai-count">${esc(state.category === "All" ? "All categories" : state.category)} · ${points.length} model${points.length === 1 ? "" : "s"}</span>
        </div>
        <div class="ai-panel ai-chart-panel">
          <div class="ai-chart-frame">
            <span class="ai-axis ai-axis-y">API burn</span>
            <div class="ai-ticks-y" aria-hidden="true">${yTicks.map((t, i) => `<span style="bottom:${((i + 0.5) / 5 * 100).toFixed(1)}%">${t}</span>`).join("")}</div>
            <div class="ai-chart" role="group" aria-label="Cost versus API burn scatter plot">${dots}</div>
            <div class="ai-ticks-x" aria-hidden="true">${xTicks.map((t, i) => `<span style="left:${((i + 0.5) / 4 * 100).toFixed(1)}%">${t}</span>`).join("")}</div>
            <span class="ai-axis ai-axis-x">Token cost</span>
          </div>
        </div>
      </section>
    `;
  }

  // Every control re-renders the whole page, which would otherwise drop
  // keyboard focus back to <body>. Re-focus the same control afterwards.
  function renderKeepingFocus(attr, value) {
    render();
    const match = [...document.querySelectorAll(`#ai-landscape-root [${attr}]`)]
      .find(el => el.getAttribute(attr) === value);
    if (match) match.focus({ preventScroll: true });
  }

  function bindControls(root) {
    const search = root.querySelector("#ai-search");
    if (search) {
      search.addEventListener("input", event => {
        state.query = event.target.value;
        render();
        const nextSearch = document.getElementById("ai-search");
        if (nextSearch) {
          nextSearch.focus();
          nextSearch.setSelectionRange(nextSearch.value.length, nextSearch.value.length);
        }
      });
    }
    root.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => {
      state.view = button.dataset.view;
      try { localStorage.setItem(VIEW_KEY, state.view); } catch (error) { /* private mode */ }
      renderKeepingFocus("data-view", button.dataset.view);
    }));
    root.querySelectorAll("[data-category]").forEach(button => button.addEventListener("click", () => {
      state.category = button.dataset.category;
      renderKeepingFocus("data-category", button.dataset.category);
    }));
    root.querySelectorAll("[data-toggle-group]").forEach(button => button.addEventListener("click", () => {
      const name = button.dataset.toggleGroup;
      if (state.collapsedGroups.has(name)) state.collapsedGroups.delete(name);
      else state.collapsedGroups.add(name);
      renderKeepingFocus("data-toggle-group", name);
    }));
    root.querySelectorAll("[data-toggle-card]").forEach(button => button.addEventListener("click", () => {
      const name = button.dataset.toggleCard;
      if (state.openCards.has(name)) state.openCards.delete(name);
      else { state.openCards.add(name); state.justOpened = name; }
      renderKeepingFocus("data-toggle-card", name);
    }));
    root.querySelectorAll("[data-toggle-row]").forEach(button => button.addEventListener("click", () => {
      const key = button.dataset.toggleRow;
      if (state.openRows.has(key)) state.openRows.delete(key);
      else state.openRows.add(key);
      renderKeepingFocus("data-toggle-row", key);
    }));
    root.querySelectorAll("[data-toggle-platform]").forEach(button => button.addEventListener("click", () => {
      const name = button.dataset.togglePlatform;
      if (state.expandedPlatforms.has(name)) state.expandedPlatforms.delete(name);
      else state.expandedPlatforms.add(name);
      renderKeepingFocus("data-toggle-platform", name);
    }));
    // A click anywhere on a row opens it too, except on its links.
    root.querySelectorAll("tr[data-row-key]").forEach(row => row.addEventListener("click", event => {
      if (event.target.closest("a, button")) return;
      const toggle = row.querySelector("[data-toggle-row]");
      if (toggle) toggle.click();
    }));
    root.querySelectorAll("[data-model-select]").forEach(select => select.addEventListener("change", () => {
      const name = select.dataset.modelSelect;
      state.openCards.add(name);
      state.activeModels[name] = select.value;
      renderKeepingFocus("data-model-select", name);
    }));
  }

  function boot() {
    // The sidebar no longer lists AI Models (it is reached from the AI Portal),
    // so the page leaves the shared nav exactly as the shell template wrote it.
    try {
      if (typeof VIEW_HANDLERS !== "undefined") {
        VIEW_HANDLERS["ai-landscape"] = { enter: () => render(), focus: false };
      }
    } catch (error) {
      console.warn("AI Models could not register with Agent Office router.", error);
    }
  }

  window.AILandscape = { render, boot };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  if (rendered) render();
})();
