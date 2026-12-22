---
title: "安装 CachyOS 后我做了什么"
date: 2026-12-22T20:20:00+08:00
slug: "cachyos-setup"
summary: "CachyOS（KDE + systemd-boot）装好之后的初始化清单：中文输入法、常用软件、WPS 与字体回退配置。"
tags: ["CachyOS", "KDE", "Linux"]
---

记录一下 CachyOS 装完后的初始配置。环境是 KDE 桌面 + systemd-boot。

## 1 软件安装

### 1.1 中文输入法

装 Fcitx5 和 rime，再用 AUR 上的 rime-ice 词库：

```bash
sudo pacman -S fcitx5 fcitx5-gtk fcitx5-qt fcitx5-configtool fcitx5-rime
paru -S rime-ice-git
```

编写 rime 的自定义配置：

```bash
nano $HOME/.local/share/fcitx5/rime/default.custom.yaml
```

填入以下内容：

```yaml
patch:
  __include: rime_ice_suggestion:/
  __patch:
    menu/page_size: 9
    key_binder/bindings/+:
      - { when: has_menu, accept: comma, send: Page_Up }
      - { when: has_menu, accept: period, send: Page_Down }
```

主要是把候选页调到 9 个，并用逗号/句号翻页。改完配置需要**重新部署**才会生效：

```bash
rm ~/.local/share/fcitx5/rime/default.yaml
fcitx5-remote -r
```

最后启用输入法。KDE 下分两种情况：

- **Wayland 会话**：系统设置 → 输入设备 → 虚拟键盘 → 选 Fcitx 5（官方推荐，不用手动配环境变量）
- **Xwayland 程序**：在 `/etc/environment` 加一行 `XMODIFIERS=@im=fcitx`，重新登录生效

### 1.2 常用软件

```bash
sudo pacman -S steam paru opencode-desktop
paru -S linuxqq wechat-bin flclash-bin
```

其中 `opencode-desktop` 是终端风的代码编辑器，和这个博客的风格正好一致。

### 1.3 WPS Office

用 flatpak 安装，并让它跟随系统输入法：

```bash
flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install flathub com.wps.Office -y
flatpak override --user --env=QT_IM_MODULE=fcitx com.wps.Office
flatpak override --user --env=XMODIFIERS=@im=fcitx com.wps.Office
```

WPS 主要是 Qt 应用，所以这里设 `QT_IM_MODULE` 就够了；另外 flatpak 沙箱读不到宿主的输入模块配置，才需要单独 override。

## 2 字体设置

### 2.1 fontconfig

目标是**简体中文优先、但拉丁字母保持原字体**：英文和数字用 Noto Sans / Noto Serif / Noto Sans Mono，只有中文缺字时才回退到对应的 CJK SC 字体。这样更接近 KDE 的默认观感，不会让英文也变成 CJK 字体自带的拉丁字形。

先建配置文件：

```bash
mkdir -p ~/.config/fontconfig/conf.d
vim ~/.config/fontconfig/conf.d/99-cjk-sc-balanced.conf
```

填入：

```xml
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <!-- binding="strong" 用于覆盖 fontconfig 2.18 的 genericfamily 弱别名 -->
  <alias binding="strong">
    <family>sans-serif</family>
    <prefer>
      <family>Noto Sans</family>
      <family>Noto Sans CJK SC</family>
    </prefer>
  </alias>

  <alias binding="strong">
    <family>serif</family>
    <prefer>
      <family>Noto Serif</family>
      <family>Noto Serif CJK SC</family>
    </prefer>
  </alias>

  <alias binding="strong">
    <family>monospace</family>
    <prefer>
      <family>Noto Sans Mono</family>
      <family>Noto Sans Mono CJK SC</family>
    </prefer>
  </alias>

  <alias binding="strong">
    <family>system-ui</family>
    <prefer>
      <family>Noto Sans</family>
      <family>Noto Sans CJK SC</family>
    </prefer>
  </alias>

  <!-- 对显式请求 Noto Sans / Noto Serif / Noto Sans Mono 的应用追加 SC 回退 -->
  <match target="pattern">
    <test name="family" compare="eq"><string>Noto Sans</string></test>
    <edit name="family" mode="append" binding="strong">
      <string>Noto Sans CJK SC</string>
    </edit>
  </match>

  <match target="pattern">
    <test name="family" compare="eq"><string>Noto Serif</string></test>
    <edit name="family" mode="append" binding="strong">
      <string>Noto Serif CJK SC</string>
    </edit>
  </match>

  <match target="pattern">
    <test name="family" compare="eq"><string>Noto Sans Mono</string></test>
    <edit name="family" mode="append" binding="strong">
      <string>Noto Sans Mono CJK SC</string>
    </edit>
  </match>
</fontconfig>
```

两点说明：

- 这份是"温和版"（拉丁优先）。如果想要最稳的"全量版"，把 genericfamily 直接指向 Noto Sans CJK SC 即可，代价是英文也用 SC 字体的拉丁字形。
- `fc-match` 用 `lang` 查询时可能仍显示 Noto Sans，这不代表中文配置失败——实际 Qt/Pango 渲染中文时会回退到 SC 字体。
