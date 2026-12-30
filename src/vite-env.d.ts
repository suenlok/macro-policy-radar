/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 构建时默认数据源，例如 https://<user>.github.io/<repo>/data/liquidity_latest.json */
  readonly VITE_DATA_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
