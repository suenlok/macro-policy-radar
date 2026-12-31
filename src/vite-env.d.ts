/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 统一数据源目录（如 https://<user>.github.io/<repo>/data），自动拼出四个板块 JSON */
  readonly VITE_DATA_BASE_URL?: string;
  /** 构建时默认央行流动性数据源 */
  readonly VITE_DATA_URL?: string;
  /** 构建时默认财政与地方债数据源 */
  readonly VITE_FISCAL_DATA_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
