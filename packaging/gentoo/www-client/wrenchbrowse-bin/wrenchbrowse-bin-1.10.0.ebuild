# Copyright 2026 WrenchBrowse contributors
# Distributed under the terms of the GNU General Public License v2

EAPI=8

inherit desktop pax-utils xdg

DESCRIPTION="Private, minimal, tracker-free web browser"
HOMEPAGE="https://github.com/WrenchBrowser/wrenchbrowse"
SRC_URI="https://github.com/WrenchBrowser/wrenchbrowse/releases/download/v${PV}/WrenchBrowse-${PV}-linux-x64.tar.gz"
S="${WORKDIR}/WrenchBrowse-${PV}-linux-x64"

LICENSE="MIT Apache-2.0"
SLOT="0"
KEYWORDS="~amd64"
IUSE=""
RESTRICT="bindist mirror strip"

RDEPEND="
	>=app-accessibility/at-spi2-core-2.46.0:2
	app-misc/ca-certificates
	dev-libs/expat
	dev-libs/glib:2
	dev-libs/libsecret
	dev-libs/nspr
	>=dev-libs/nss-3.26
	media-fonts/liberation-fonts
	media-libs/alsa-lib
	media-libs/fontconfig
	media-libs/freetype
	media-libs/mesa[gbm(+)]
	net-misc/curl
	net-print/cups
	sys-apps/dbus
	sys-apps/util-linux
	sys-libs/glibc
	sys-libs/libcap
	x11-libs/cairo
	x11-libs/gdk-pixbuf:2
	|| (
		x11-libs/gtk+:3[X]
		gui-libs/gtk:4[X]
	)
	x11-libs/libdrm
	x11-libs/libnotify
	>=x11-libs/libX11-1.5.0
	x11-libs/libXcomposite
	x11-libs/libXdamage
	x11-libs/libXext
	x11-libs/libXfixes
	x11-libs/libXrandr
	x11-libs/libXScrnSaver
	x11-libs/libXtst
	x11-libs/libxcb
	x11-libs/libxkbcommon
	x11-libs/libxshmfence
	x11-libs/pango
	x11-misc/xdg-utils
"

QA_PREBUILT="*"

src_install() {
	local appdir="/opt/wrenchbrowse"

	dodir "${appdir}"
	cp -a "${S}/." "${ED}${appdir}/" || die "Failed to install WrenchBrowse files"

	# Let Chromium's sandbox helper work on systems without unprivileged user namespaces.
	fowners root:root "${appdir}/chrome-sandbox" || die
	fperms 4755 "${appdir}/chrome-sandbox" || die
	pax-mark m "${ED}${appdir}/wrenchbrowse"

	cat > "${T}/wrenchbrowse" <<-EOF || die "Failed to create launcher"
		#!/bin/sh
		exec ${appdir}/wrenchbrowse "\$@"
	EOF
	dobin "${T}/wrenchbrowse"

	newicon -s 512 "${FILESDIR}/wrenchbrowse.png" wrenchbrowse.png
	domenu "${FILESDIR}/wrenchbrowse.desktop"
}

pkg_postinst() {
	xdg_desktop_database_update
	xdg_icon_cache_update
}

pkg_postrm() {
	xdg_desktop_database_update
	xdg_icon_cache_update
}
