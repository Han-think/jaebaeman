(function(root) {
  "use strict";
  var API_PREFIX = "/api/v1";
  var TOKEN_KEY = "greenhouse-central-access-token-v1";
  var ORIGIN_KEY = "greenhouse-central-api-origin-v1";
  var token = readSession(TOKEN_KEY);
  var apiOrigin = readSession(ORIGIN_KEY) || "http://127.0.0.1:8000";
  function readSession(key) {
    try {
      return root.sessionStorage ? root.sessionStorage.getItem(key) : null;
    } catch (_) {
      return null;
    }
  }
  function writeSession(key, value) {
    try {
      if (!root.sessionStorage) return;
      if (value === null || value === void 0 || value === "") root.sessionStorage.removeItem(key);
      else root.sessionStorage.setItem(key, String(value));
    } catch (_) {
    }
  }
  function normalizeOrigin(value) {
    var parsed;
    try {
      parsed = new URL(String(value || "").trim());
    } catch (_) {
      throw new Error("중앙 API 주소를 확인해 주세요. 예: http://127.0.0.1:8000");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("중앙 API 주소는 http 또는 https를 사용해야 합니다.");
    }
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new Error("API 주소에는 계정, 비밀번호, 검색값을 넣지 말고 서버 주소만 입력해 주세요.");
    }
    var path = parsed.pathname.replace(/\/+$/, "");
    if (path.endsWith(API_PREFIX)) path = path.slice(0, -API_PREFIX.length);
    return parsed.origin + path;
  }
  function setBaseUrl(value) {
    apiOrigin = normalizeOrigin(value);
    writeSession(ORIGIN_KEY, apiOrigin);
    return apiOrigin;
  }
  function getBaseUrl() {
    return apiOrigin;
  }
  function getToken() {
    return token;
  }
  function hasToken() {
    return Boolean(token);
  }
  function setToken(value) {
    token = value || null;
    writeSession(TOKEN_KEY, token);
  }
  function clearToken() {
    setToken(null);
  }
  async function request(path, options) {
    options = options || {};
    if (!root.fetch) throw new Error("이 브라우저에서 서버 요청을 사용할 수 없습니다.");
    var headers = Object.assign({ Accept: "application/json" }, options.headers || {});
    var requestOptions = { method: options.method || "GET", headers, cache: "no-store" };
    if (options.body !== void 0) {
      headers["Content-Type"] = "application/json";
      requestOptions.body = JSON.stringify(options.body);
    } else if (options.rawBody !== void 0) {
      headers["Content-Type"] = options.contentType || "text/csv";
      requestOptions.body = options.rawBody;
    }
    if (options.auth !== false && token) headers.Authorization = "Bearer " + token;
    if (options.signal) requestOptions.signal = options.signal;
    var response;
    try {
      response = await root.fetch(apiOrigin + API_PREFIX + path, requestOptions);
    } catch (error) {
      if (error && error.name === "AbortError") throw error;
      throw new Error("중앙 서버에 연결하지 못했습니다. 주소, 터널, 서버 실행 상태를 확인해 주세요.");
    }
    var payload = null;
    if (response.status !== 204) {
      var text = "";
      try {
        text = await response.text();
      } catch (_) {
      }
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch (_) {
          payload = { detail: text.slice(0, 300) };
        }
      }
    }
    if (!response.ok) {
      if (response.status === 401) clearToken();
      var detail = payload && (payload.detail || payload.message || payload.error);
      var message = typeof detail === "string" ? detail : "요청을 처리하지 못했습니다.";
      var failure = new Error(message + " (HTTP " + response.status + ")");
      failure.status = response.status;
      failure.payload = payload;
      throw failure;
    }
    return payload;
  }
  function query(values) {
    var params = new URLSearchParams();
    Object.keys(values || {}).forEach(function(key) {
      var value = values[key];
      if (value !== null && value !== void 0 && value !== "") params.set(key, String(value));
    });
    var serialized = params.toString();
    return serialized ? "?" + serialized : "";
  }
  var api = {
    setBaseUrl,
    getBaseUrl,
    getToken,
    hasToken,
    clearToken,
    login: async function(username, password) {
      var result = await request("/auth/login", {
        method: "POST",
        auth: false,
        body: { username, password }
      });
      if (!result || !result.access_token) throw new Error("로그인 응답에 접속 토큰이 없습니다.");
      setToken(result.access_token);
      return result;
    },
    logout: async function() {
      try {
        if (token) await request("/auth/logout", { method: "POST" });
      } finally {
        clearToken();
      }
    },
    me: function() {
      return request("/auth/me");
    },
    sites: function() {
      return request("/sites");
    },
    greenhouses: function() {
      return request("/greenhouses");
    },
    state: function(greenhouseId) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/state");
    },
    observations: function(greenhouseId, params) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/observations" + query(params));
    },
    events: function(greenhouseId, params) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/events" + query(params));
    },
    acknowledgeEvent: function(eventId) {
      return request("/events/" + encodeURIComponent(eventId) + "/acknowledge", { method: "POST" });
    },
    // 예측 (ML 3단계, server/app/routes_forecast.py)
    forecast: function(greenhouseId) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/forecast");
    },
    forecastHistory: function(greenhouseId, hours) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/forecast/history" + query({ hours }));
    },
    mlModels: function(greenhouseId) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/ml/models");
    },
    mlJob: function(greenhouseId, jobId) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/ml/jobs/" + encodeURIComponent(jobId));
    },
    retrainFromRecords: function(greenhouseId) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/ml/retrain-from-records", { method: "POST", body: {} });
    },
    retrainUpload: function(greenhouseId, fileOrText, filename) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/ml/retrain" + query({ filename: filename || "기록.csv" }), { method: "POST", rawBody: fileOrText, contentType: "text/csv" });
    },
    acknowledgeAlert: function(alertId) {
      return request("/alerts/" + encodeURIComponent(alertId) + "/acknowledge", { method: "POST", body: {} });
    },
    resolveAlert: function(alertId, reason) {
      var normalizedReason = String(reason || "").trim();
      if (!normalizedReason) throw new Error("알림 해결에는 공백이 아닌 사유가 필요합니다.");
      if (Array.from(normalizedReason).length > 500) throw new Error("알림 해결 사유는 500자 이내로 입력해 주세요.");
      return request("/alerts/" + encodeURIComponent(alertId) + "/resolve", {
        method: "POST",
        body: { reason: normalizedReason }
      });
    },
    latestDecision: function(greenhouseId) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/decisions/latest");
    },
    runs: function(greenhouseId, params) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/runs" + query(params));
    },
    run: function(runId) {
      return request("/runs/" + encodeURIComponent(runId));
    },
    createRun: function(greenhouseId, body) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/runs", { method: "POST", body });
    },
    runAction: function(runId, action) {
      if (["pause", "resume", "reset", "stop"].indexOf(action) < 0) throw new Error("허용되지 않은 가상 운영 동작입니다.");
      return request("/runs/" + encodeURIComponent(runId) + "/" + action, { method: "POST" });
    },
    completeVirtualHarvest: function(runId, body) {
      return request("/runs/" + encodeURIComponent(runId) + "/virtual-harvest-complete", { method: "POST", body });
    },
    commands: function(greenhouseId, params) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/commands" + query(params));
    },
    createCommand: function(greenhouseId, body) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/commands", { method: "POST", body });
    },
    createManualOverrideCommand: function(greenhouseId, body) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/commands/manual-override", { method: "POST", body });
    },
    commandAction: function(commandId, action) {
      if (["approve", "reject"].indexOf(action) < 0) throw new Error("허용되지 않은 가상 명령 동작입니다.");
      return request("/commands/" + encodeURIComponent(commandId) + "/" + action, { method: "POST" });
    },
    createSite: function(body) {
      return request("/sites", { method: "POST", body });
    },
    createGreenhouse: function(siteId, body) {
      return request("/sites/" + encodeURIComponent(siteId) + "/greenhouses", { method: "POST", body });
    },
    createDataset: function(greenhouseId, body) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/datasets", { method: "POST", body });
    },
    createDevice: function(greenhouseId, body) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/devices", { method: "POST", body });
    },
    siteContext: function(siteId) {
      return request("/sites/" + encodeURIComponent(siteId) + "/context");
    },
    weatherCatalog: function() {
      return request("/catalog/weather");
    },
    weatherSources: function(siteId) {
      return request("/sites/" + encodeURIComponent(siteId) + "/weather-sources");
    },
    weatherObservations: function(siteId, params) {
      return request("/sites/" + encodeURIComponent(siteId) + "/weather-observations" + query(params));
    },
    forecasts: function(siteId, params) {
      return request("/sites/" + encodeURIComponent(siteId) + "/forecasts" + query(params));
    },
    resourceCatalog: function() {
      return request("/catalog/resource-screening");
    },
    resourceAssessments: function(greenhouseId, params) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/resource-assessments" + query(params));
    },
    createResourceAssessment: function(greenhouseId, body) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/resource-assessments", { method: "POST", body });
    },
    registerFieldCropCycle: function(greenhouseId, body) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/field-crop-cycles", { method: "POST", body });
    },
    recordFieldHarvest: function(greenhouseId, body) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/field-outcomes", { method: "POST", body });
    },
    recordFieldHarvestCoverageManifest: function(greenhouseId, body) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/field-harvest-coverage-manifests", { method: "POST", body });
    },
    recordFieldEnergyReading: function(greenhouseId, body) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/field-energy-readings", { method: "POST", body });
    },
    fieldOutcomeKpis: function(greenhouseId, params) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/field-outcome-kpis" + query(params));
    },
    systemStatus: function() {
      return request("/system/status");
    },
    queueReport: function(greenhouseId, body) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/reports", { method: "POST", body });
    },
    reports: function(greenhouseId, params) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/reports" + query(params));
    },
    job: function(jobId) {
      return request("/jobs/" + encodeURIComponent(jobId));
    },
    report: function(reportId) {
      return request("/reports/" + encodeURIComponent(reportId));
    },
    jobs: function(greenhouseId, params) {
      return request("/greenhouses/" + encodeURIComponent(greenhouseId) + "/jobs" + query(params));
    },
    health: function(ready) {
      return request(ready ? "/health/ready" : "/health/live", { auth: false });
    }
  };
  root.GreenhouseCentralAPI = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
