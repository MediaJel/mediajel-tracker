/**
 * What the assistant service renders for one tried edit, recorded from the service's own code, so the
 * edit test in fixtures.spec.ts (edit.html) runs the exact block a deploy would carry without
 * importing the service.
 *
 * The service is amplication-nestjs-microservices' external-service: `renderBlock` and `versionOf`
 * in its `features/integrations-assistant/services/overrides-block.ts` produced these, and
 * `POST /api/assistant/overrides/preview` answers with the same text. This is a copy of that output,
 * not a description of it: when the renderer changes, record it again from there.
 */
export const EDITED_APP = "e2e-edit";
export const EDIT = { "s2.pv": "e2e-edited-nexxen" };

/** `versionOf(EDITED_APP, EDIT)` */
export const EDIT_VERSION = "v-c6641d40";

/** `renderBlock(EDITED_APP, EDIT)` */
export const EDIT_BLOCK = `;/* mediajel-assistant:overrides e2e-edit begin
 * The tag configuration for e2e-edit, edited in the MediaJel Integrations Assistant. It merges
 * into whatever this file and the domain file set in window.overrides, for this tag alone, and it
 * never throws. Change it in the assistant; to undo it, delete this block, markers included.
 */
(function (appId, edits, version) {
  try {
    var tried = window["__mediajelAssistantOverrides"];
    if (tried && tried[appId] && tried[appId] !== version) return;
    var has = Object.prototype.hasOwnProperty;
    var copy = function (from, into) {
      for (var key in from) if (has.call(from, key)) into[key] = from[key];
      return into;
    };
    var edited = function (base) {
      return copy(edits, copy(base, {}));
    };
    var hide = function (holder, value) {
      Object.defineProperty(holder, appId, { value: value, enumerable: false, configurable: true, writable: true });
    };
    var current = window.overrides;
    if (Array.isArray(current)) {
      for (var i = 0; i < current.length; i += 1) {
        if (current[i] && (current[i].tag === appId || current[i].appId === appId)) {
          current[i] = edited(current[i]);
          return;
        }
      }
      current.push(edited({ appId: appId }));
      return;
    }
    if (current && typeof current === "object") {
      if (current[appId] && typeof current[appId] === "object") {
        current[appId] = edited(current[appId]);
        return;
      }
      var flat = {};
      for (var name in current) if (has.call(current, name) && typeof current[name] !== "object") flat[name] = current[name];
      hide(current, edited(flat));
      return;
    }
    var defaults = {};
    var scripts = document.getElementsByTagName("script");
    for (var s = 0; s < scripts.length; s += 1) {
      var src = scripts[s].src || "";
      var query = new URLSearchParams(src.substring(src.indexOf("?")));
      if ((query.get("appId") || query.get("mediajelAppId")) === appId) {
        if (!query.get("s3.pv")) defaults["s3.pv"] = "00000";
        if (!query.get("s3.tr")) defaults["s3.tr"] = "00000";
        break;
      }
    }
    window.overrides = {};
    hide(window.overrides, edited(defaults));
  } catch (error) {
    if (window.console) window.console.warn("[MediaJel] The assistant's overrides for " + appId + " were not applied:", error);
  }
})("e2e-edit", {"s2.pv":"e2e-edited-nexxen"}, "v-c6641d40");
/* mediajel-assistant:overrides e2e-edit end */`;
