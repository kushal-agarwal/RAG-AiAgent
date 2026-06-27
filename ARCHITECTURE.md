# RAG Lab - Application Architecture

RAG Lab is an interactive educational platform designed to teach students how Retrieval-Augmented Generation (RAG) works internally. Below is the directory layout and the responsibility of each folder.

## Folder Directory Map & Responsibilities

```
rag-lab/
├── prisma/
│   ├── schema.prisma            # Database schema mapping SQLite tables (Users, Experiments, Execution History logs)
│   └── dev.db                   # Local SQLite instance (facilitates quick local prototyping without heavy setup)
├── public/                      # Static assets (diagrams, logo icons, and client-accessible SVGs)
├── src/
│   ├── app/                     # Next.js App Router root folder
│   │   ├── api/                 # Next.js Serverless API endpoints
│   │   │   ├── auth/            # NextAuth credential verification routes
│   │   │   ├── agent/           # Handlers for streaming and running the LangGraph state transitions
│   │   │   └── history/         # API endpoints for returning student run histories
│   │   ├── login/               # Portal routing for authentication
│   │   ├── layout.tsx           # Global app layouts, HTML wrapper, metadata settings
│   │   └── page.tsx             # Main playground dashboard containing interactive visualizers
│   ├── components/              # Interactive components mapping RAG phases
│   │   ├── ui/                  # Atom-level component primitives (buttons, text fields, cards, custom selectors)
│   │   ├── flow/                # Canvas-based elements mapping stages
│   │   ├── IngestionStage.tsx   # Panel detailing text cleaning, parsing, and chunk size effects
│   │   ├── RetrievalStage.tsx   # Panel showing similarity queries, cosine comparisons, and Top-K results
│   │   └── GenerationStage.tsx  # Panel presenting prompt construction and LLM answer generation
│   ├── lib/                     # Server and agent helper libraries
│   │   ├── db.ts                # Prisma client singleton connection manager
│   │   ├── auth.ts              # Custom NextAuth hooks and server-side configurations
│   │   └── agent/               # LangGraph workflow orchestration folder
│   │       ├── state.ts         # Serializable schema describing RAG states
│   │       └── ragGraph.ts      # Multi-agent node configuration and wiring
│   └── styles/                  # Clean vanilla CSS (pure styling, no Tailwind utilities)
│       ├── globals.css          # Design tokens (colors, animations, variables, resets)
│       └── components/          # Specific styling sheets for individual interactive components
├── .env.example                 # Template declaring required environment variables (Gemini, Pinecone, NextAuth secrets)
├── tsconfig.json                # TypeScript compiler config
├── package.json                 # Target npm dependencies and development scripts
└── next.config.js               # Next.js operational configuration
```
