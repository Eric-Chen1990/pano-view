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
export type PageSummary = { slug: string; title: string; label: string; description: string };
export type ArticlePage = PageSummary & {
  html: string;
  anchors: Anchor[];
  alternateAnchors: Record<string, string>;
};
export const settings = generated.settings;
export const navigation: Record<Language, PageSummary[]> = generated.pages;
export const tasks = generated.tasks;
type RelatedLink = { target: string; label: string };
export const articleLinks: Record<Language, Record<string, { next?: RelatedLink[]; reference?: RelatedLink[] }>> =
  generated.relatedLinks;

export function taskLocation(language: Language, slug: string) {
  for (const task of tasks[language]) {
    const group = task.groups.find((entry) => entry.articles.includes(slug));
    if (group) return { task, group };
  }
}

export const copy = {
  en: {
    sections: { guides: "Task guides", api: "API reference", config: "Configuration", changelog: "Changelog" },
    home: "Pano View Docs",
    description: "Learn how to display 360° panoramas in React, build virtual tours, play 360° video, and convert images into multiresolution tiles.",
    search: "Search guides, components, and fields…",
    try: "Try",
    keywords: ["Hotspot navigation", "PanoViewer", "project.json"],
    getStarted: "Get started",
    allGuides: "All guides",
    topics: {
      react: { label: "React and Next.js", title: "Show a panorama in React", description: "Display a 2:1 image and set the initial view." },
      tiles: { label: "Panorama tiles", title: "Reuse krpano cube tiles", description: "Map an existing tile pyramid to a React viewer." },
      tour: { label: "Tour editor", title: "Build a two-scene tour", description: "Connect scenes with a hotspot and export the tour." },
      video: { label: "360° video", title: "Play 360° video in React", description: "Set up inline playback and try the video example." },
      converter: { label: "Converter", title: "Generate panorama tiles", description: "Run the Converter CLI and inspect the output files." },
    },
    sectionDescriptions: {
      guides: "Build panorama viewers, virtual tours and 360° video players, or convert images into tiles.",
      api: "Check public React components, editor APIs and Converter commands by package.",
      config: "Find the fields and schemas for projects, viewer sources and tile manifests.",
      changelog: "See what changed in published Viewer, Editor and Converter releases.",
    },
    read: "Read guide",
    menu: "Navigation",
    toc: "On this page",
    theme: "Color theme",
    system: "System",
    light: "Light",
    dark: "Dark",
    close: "Close",
    noResults: "No results. Try a component name or a shorter term.",
    searchError: "Search is temporarily unavailable.",
    retry: "Retry search",
    loading: "Loading search…",
    copy: "Copy code",
    copied: "Copied",
    copyError: "Could not copy",
    skip: "Skip to content",
    notFound: "Page not found",
    versions: "Package versions",
    preview: "Workspace preview",
    taskIndex: "Browse all tasks",
    contents: "Documentation contents",
    expandContents: "Browse documentation",
    related: "Related reference",
    next: "Next steps",
    symbols: "Find an API symbol",
    fields: "Find a configuration field",
    versionsIndex: "Find a release",
    wrap: "Wrap code",
  },
  "zh-cn": {
    sections: { guides: "任务指南", api: "API 参考", config: "配置参考", changelog: "更新日志" },
    home: "Pano View 文档",
    description: "学习在 React 中展示 360° 全景、制作虚拟导览、播放全景视频，并将图像转换成多分辨率瓦片。",
    search: "搜索功能、组件和配置字段…",
    try: "试试",
    keywords: ["热点跳转", "PanoViewer", "project.json"],
    getStarted: "快速开始",
    allGuides: "全部指南",
    topics: {
      react: { label: "React 与 Next.js", title: "在 React 中显示全景图", description: "加载 2:1 全景图并设置初始视角。" },
      tiles: { label: "全景瓦片", title: "复用 krpano 立方体瓦片", description: "将已有的多分辨率瓦片接入 React 查看器。" },
      tour: { label: "导览编辑器", title: "用编辑器制作双场景导览", description: "用热点连接场景并导出导览。" },
      video: { label: "360° 视频", title: "在 React 中播放全景视频", description: "配置内联播放并试用视频示例。" },
      converter: { label: "图像转换器", title: "生成多级全景瓦片", description: "运行 Converter 命令并检查输出文件。" },
    },
    sectionDescriptions: {
      guides: "查阅全景图、虚拟导览、360° 视频及图像切片的操作指南。",
      api: "按包查阅 React 组件、编辑器接口和 Converter 命令。",
      config: "查阅导览项目、全景来源和瓦片清单的字段与架构。",
      changelog: "查看 Viewer、Editor 和 Converter 已发布版本的变更。",
    },
    read: "阅读指南",
    menu: "导航",
    toc: "本页目录",
    theme: "颜色主题",
    system: "跟随系统",
    light: "浅色",
    dark: "深色",
    close: "关闭",
    noResults: "没有找到结果。试试组件名或更短的关键词。",
    searchError: "暂时无法搜索。",
    retry: "重试搜索",
    loading: "正在加载搜索…",
    copy: "复制代码",
    copied: "已复制",
    copyError: "复制失败",
    skip: "跳到正文",
    notFound: "找不到页面",
    versions: "包版本",
    preview: "工作区预览",
    taskIndex: "浏览全部任务",
    contents: "文档目录",
    expandContents: "展开文档目录",
    related: "相关参考",
    next: "下一步",
    symbols: "查找 API 符号",
    fields: "查找配置字段",
    versionsIndex: "查找版本",
    wrap: "代码折行",
  },
} as const;
