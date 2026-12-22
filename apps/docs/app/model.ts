import generated from "../.generated/navigation.json";

export const languages = ["en", "zh-cn"] as const;
export const sections = ["guides", "api", "config", "changelog"] as const;
export type Language = typeof languages[number];
export type Section = typeof sections[number];

export function isLanguage(value?: string): value is Language {
  return languages.some((language) => language === value);
}

export function isSection(value: string): value is Section {
  return sections.some((section) => section === value);
}

export function otherLanguage(language: Language): Language {
  return language === "en" ? "zh-cn" : "en";
}

export function localPath(language: Language, slug = "") {
  return `/${language}${slug ? `/${slug}` : ""}`;
}

export type Anchor = { id: string; title: string; depth: number };
export type PageSummary = { slug: string; title: string; description: string };
export type ArticlePage = PageSummary & {
  html: string;
  anchors: Anchor[];
  alternateAnchors: Record<string, string>;
};
export const settings = generated.settings;
export const navigation: Record<Language, PageSummary[]> = generated.pages;

export const copy = {
  en: {
    sections: { guides: "Guides", api: "API reference", config: "Configuration", changelog: "Changelog" },
    home: "Pano View Docs",
    description: "Explore panorama playback, tour editing, and image conversion.",
    search: "Search guides, components, and fields…",
    try: "Try",
    keywords: ["Hotspot navigation", "PanoViewer", "project.json"],
    getStarted: "Get started",
    allGuides: "All guides",
    browse: "Browse by package",
    help: "Troubleshooting",
    developers: "For developers",
    developerTitle: "Show a panorama in React",
    developerBody: "Load an image and set the initial view.",
    creators: "For creators",
    creatorTitle: "Build a two-scene tour",
    creatorBody: "Link two scenes and export a site.",
    read: "Read guide",
    menu: "Navigation",
    toc: "On this page",
    theme: "Color theme",
    system: "System",
    light: "Light",
    dark: "Dark",
    close: "Close",
    noResults: "No results. Try a component name or a shorter term.",
    searchError: "Search is temporarily unavailable. Close and reopen search to retry.",
    loading: "Loading search…",
    copy: "Copy code",
    copied: "Copied",
    copyError: "Could not copy",
    skip: "Skip to content",
    notFound: "Page not found",
    versions: "Package versions",
    preview: "Workspace preview",
  },
  "zh-cn": {
    sections: { guides: "指南", api: "API 参考", config: "配置参考", changelog: "更新日志" },
    home: "Pano View 文档",
    description: "查阅全景播放、导览编辑和图像转换的使用方法。",
    search: "搜索功能、组件和配置字段…",
    try: "试试",
    keywords: ["热点跳转", "PanoViewer", "project.json"],
    getStarted: "快速开始",
    allGuides: "全部指南",
    browse: "按包浏览",
    help: "故障排查",
    developers: "开发者入门",
    developerTitle: "在 React 中显示全景图",
    developerBody: "加载图像并设置初始视角。",
    creators: "创作者入门",
    creatorTitle: "用编辑器制作双场景导览",
    creatorBody: "连接两个场景并导出网站。",
    read: "阅读指南",
    menu: "导航",
    toc: "本页目录",
    theme: "颜色主题",
    system: "跟随系统",
    light: "浅色",
    dark: "深色",
    close: "关闭",
    noResults: "没有找到结果。试试组件名或更短的关键词。",
    searchError: "暂时无法搜索。请关闭后重新打开搜索重试。",
    loading: "正在加载搜索…",
    copy: "复制代码",
    copied: "已复制",
    copyError: "复制失败",
    skip: "跳到正文",
    notFound: "找不到页面",
    versions: "包版本",
    preview: "工作区预览",
  },
} as const;
