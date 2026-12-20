(function (global) {
  const sites = {
    kemono: {
      key: "kemono",
      name: "Kemono",
      hostname: "kemono.cr",
      siteOrigin: "https://kemono.cr",
      apiOrigin: "https://kemono.cr/api/v1",
      apiAccept: "text/css",
      fileUrlPattern: /^https:\/\/(?:(?:n\d+\.)?kemono\.cr\/data\/|img\.kemono\.cr\/thumbnail\/data\/)/,
      profileHasPostCount: true,
      permissionOrigins: [
        "https://kemono.cr/*",
        "https://*.kemono.cr/*"
      ],
      iconUrl(service, creatorId) {
        return `https://img.kemono.cr/icons/${encodeURIComponent(service)}/${encodeURIComponent(creatorId)}`;
      }
    },
    pawchive: {
      key: "pawchive",
      name: "Pawchive",
      hostname: "pawchive.pw",
      siteOrigin: "https://pawchive.pw",
      apiOrigin: "https://pawchive.pw/api/v1",
      apiAccept: "application/json",
      fileUrlPattern: /^https:\/\/(?:(?:file|n\d+)\.pawchive\.pw\/data\/|t\d+\.pawchive\.pw\/f\/|img\.pawchive\.pw\/thumbnail\/data\/)/,
      profileHasPostCount: false,
      permissionOrigins: [
        "https://pawchive.pw/*",
        "https://*.pawchive.pw/*"
      ],
      iconUrl(service, creatorId) {
        return `https://pawchive.pw/icons/${encodeURIComponent(service)}/${encodeURIComponent(creatorId)}`;
      }
    }
  };

  function get(siteKey) {
    const site = sites[siteKey];
    if (!site) throw new Error(`Unsupported source site: ${siteKey || "(missing)"}`);
    return site;
  }

  function fromHostname(hostname) {
    const normalized = String(hostname || "").toLowerCase();
    return Object.values(sites).find(
      (site) => normalized === site.hostname || normalized.endsWith(`.${site.hostname}`)
    ) || null;
  }

  function creatorPath(service, creatorId) {
    return `/${encodeURIComponent(service)}/user/${encodeURIComponent(creatorId)}`;
  }

  function postListUrls(siteKey, service, creatorId, query = {}) {
    const site = get(siteKey);
    const base = `${site.apiOrigin}${creatorPath(service, creatorId)}`;
    const params = new URLSearchParams();
    params.set("o", String(query.offset || 0));
    if (query.tag) params.set("tag", query.tag);
    if (query.q) params.set("q", query.q);
    const suffix = `?${params.toString()}`;
    return siteKey === "pawchive"
      ? [`${base}/posts${suffix}`, `${base}${suffix}`]
      : [`${base}/posts${suffix}`];
  }

  function normalizeAssetUrl(siteKey, value) {
    const site = get(siteKey);
    const source = String(value || "").trim();
    if (!source) return null;

    if (!URL.canParse(source, site.siteOrigin)) return null;
    const url = new URL(source, site.siteOrigin);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (url.hostname === "img." + site.hostname && url.pathname.startsWith("/thumbnail/data/")) {
      url.hostname = site.hostname;
      url.pathname = url.pathname.slice("/thumbnail".length);
    }
    if (url.hostname === site.hostname) {
      if (/^\/[\da-f]{2,3}\/[\da-f]{2}\/[\da-f]{64}\./i.test(url.pathname)) {
        url.pathname = "/data" + url.pathname;
      }
      if (siteKey === "pawchive" && url.pathname.startsWith("/data/")) {
        url.hostname = "file.pawchive.pw";
      }
    }
    url.hash = "";
    return url.href;
  }

  function attachmentUrl(siteKey, attachment) {
    const site = get(siteKey);
    let source = String(attachment?.temp_url || attachment?.path || "").trim();
    if (!source) return null;

    // API paths omit /data. Page links and temporary URLs already point to the file.
    if (!/^(?:[a-z][\w+.-]*:|\/\/)/i.test(source)) {
      const path = source.replace(/\\/g, "/").replace(/^\/?(?:data\/)?/i, "");
      const origin = attachment.server || site.siteOrigin;
      if (!URL.canParse("/data/" + path, origin)) return null;
      source = new URL("/data/" + path, origin).href;
    }
    const href = normalizeAssetUrl(siteKey, source);
    return site.fileUrlPattern.test(href) ? href : null;
  }

  function previewUrl(siteKey, source) {
    const site = get(siteKey);
    if (!site.fileUrlPattern.test(source)) return null;
    const match = new URL(source).pathname.match(
      /^\/data\/[\da-f]{2,3}\/[\da-f]{2}\/([\da-f]{64}\.[a-z0-9]+)$/i
    );
    if (!match) return null;
    // Preview folders always use two pairs of hash digits, even on Pawchive's new servers.
    const file = match[1];
    return `https://img.${site.hostname}/thumbnail/data/${file.slice(0, 2)}/${file.slice(2, 4)}/${file}`;
  }

  global.ExtensionSites = Object.freeze({
    sites: Object.freeze(sites),
    get,
    fromHostname,
    creatorPath,
    postListUrls,
    normalizeAssetUrl,
    attachmentUrl,
    previewUrl
  });
})(globalThis);
