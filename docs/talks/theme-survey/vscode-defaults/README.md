# VS Code's built-in themes

The theme files of VS Code's `theme-defaults` extension at release 1.148.0, copied unchanged from
`microsoft/vscode` (`extensions/theme-defaults/themes/`, tag `1.148.0`), under the MIT License,
Copyright (c) Microsoft Corporation. At that release the defaults are Dark 2026 and Light 2026
(`ThemeSettingDefaults` in `src/vs/workbench/services/themes/common/workbenchThemeService.ts`);
each includes the Modern theme, which includes the Plus theme, which includes the Visual Studio theme.

`extract.ts` measures them as a reference beside the ranked themes, never as part of the ranking.
