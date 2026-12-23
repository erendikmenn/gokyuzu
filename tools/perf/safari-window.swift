// A window with the system's own WebKit (the engine of this Mac's Safari) and an empty data store, driven by lines on stdin. Playwright's
// WebKit keeps no page for "back" (its page cache is off), so what a page that was left still holds shows here only.
//   xcrun swiftc -O -o <out> tools/perf/safari-window.swift        <out> <width> <height> <device pixel ratio>
//   go <url> | back | js <expression> | quit     answers on stdout as "> …", page events as "· …" (tools/perf/page-change.mjs)
// The page counts as visible behind a locked screen too, as in a headless browser; pages open as a tablet (?device=tablet&touch=1).
import Cocoa
import WebKit

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler {
  var window: NSWindow!, web: WKWebView!
  func say(_ s: String) { FileHandle.standardOutput.write((s.replacingOccurrences(of: "\n", with: " ") + "\n").data(using: .utf8)!) }
  func number(_ i: Int, _ d: Double) -> Double { CommandLine.arguments.count > i ? Double(CommandLine.arguments[i]) ?? d : d }
  /** WebKit's private switches for tests; one that is gone is reported and left out. */
  func method(_ o: NSObject, _ name: String) -> (IMP, Selector)? {
    let s = NSSelectorFromString(name)
    if o.responds(to: s) { return (o.method(for: s), s) }
    say("· no \(name)"); return nil
  }
  func set(_ o: NSObject, _ name: String, _ v: Bool) {
    if let (f, s) = method(o, name) { unsafeBitCast(f, to: (@convention(c) (AnyObject, Selector, Bool) -> Void).self)(o, s, v) }
  }
  func applicationDidFinishLaunching(_ n: Notification) {
    let c = WKWebViewConfiguration(); c.websiteDataStore = .nonPersistent()
    let hook = """
      if (!/device=/.test(location.search) && !/\\.json$/.test(location.pathname)) history.replaceState(history.state, '', location.pathname + (location.search ? location.search + '&' : '?') + 'device=tablet&touch=1&telemetry=0');
      { const say = (s) => webkit.messageHandlers.say.postMessage(s);
        addEventListener('pageshow', (e) => say('pageshow persisted=' + e.persisted)); addEventListener('pagehide', (e) => say('pagehide persisted=' + e.persisted)); addEventListener('error', (e) => say('error ' + e.message));
        for (const k of ['warn', 'error']) { const o = console[k]; console[k] = (...a) => { say(k + ' ' + a.map(String).join(' ').slice(0, 200)); o.apply(console, a); }; } }
      """
    c.userContentController.addUserScript(WKUserScript(source: hook, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    c.userContentController.add(self, name: "say")
    set(c.preferences, "_setHiddenPageDOMTimerThrottlingEnabled:", false); set(c.preferences, "_setPageVisibilityBasedProcessSuppressionEnabled:", false)
    let size = NSSize(width: number(1, 1180), height: number(2, 820))
    web = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: c); web.navigationDelegate = self
    set(web, "_setWindowOcclusionDetectionEnabled:", false)
    if let (f, s) = method(web, "_setOverrideDeviceScaleFactor:") { unsafeBitCast(f, to: (@convention(c) (AnyObject, Selector, CGFloat) -> Void).self)(web, s, CGFloat(number(3, 2))) }
    window = NSWindow(contentRect: NSRect(origin: NSPoint(x: 60, y: 60), size: size), styleMask: [.titled], backing: .buffered, defer: false)
    window.contentView = web; window.orderFrontRegardless()
    DispatchQueue.global().async { while let l = readLine() { DispatchQueue.main.async { self.run(l) } }; DispatchQueue.main.async { NSApp.terminate(nil) } }
  }
  func run(_ line: String) {
    let p = line.split(separator: " ", maxSplits: 1).map(String.init), rest = p.count > 1 ? p[1] : ""
    switch p.first ?? "" {
    case "go": if let u = URL(string: rest) { web.load(URLRequest(url: u)) }; say("> go")
    case "back": web.goBack(); say("> back")
    case "js": web.callAsyncJavaScript("return String(await (\(rest)))", arguments: [:], in: nil, in: .page) { r in
      switch r { case .success(let v): self.say("> \(v ?? "")"); case .failure(let e): self.say("> error \((e as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? e)") } }
    case "quit": say("> quit"); NSApp.terminate(nil)
    default: say("> ?") }
  }
  func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) { say("· \(m.body)") }
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { say("· the page's process ended") }
}
let app = NSApplication.shared; app.setActivationPolicy(.accessory)
let delegate = App(); app.delegate = delegate; app.run()
