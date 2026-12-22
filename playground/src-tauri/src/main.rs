//! The Mac window around Style Studio. It starts the bundled server, shows it,
//! and lets it stop when the app quits. The page gets no access to Rust: there
//! are no commands and no capabilities, so everything goes through the server.

use std::{
    fs::File,
    io::{Read, Write},
    net::TcpStream,
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};
use tauri::{
    menu::{AboutMetadata, MenuBuilder, MenuItemBuilder, SubmenuBuilder},
    webview::NewWindowResponse,
    AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder,
};

/// Kept for the life of the app. The server exits when its stdin closes, which
/// also happens if this app crashes or is force quit.
struct Server(Mutex<Option<Child>>);

fn port() -> u16 {
    std::env::var("STYLE_STUDIO_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(4400)
}

fn address() -> Url {
    format!("http://localhost:{}/", port()).parse().unwrap()
}

enum Port {
    Free,
    StyleStudio,
    SomethingElse,
}

fn look() -> Port {
    let Ok(mut stream) = TcpStream::connect(("localhost", port())) else { return Port::Free };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let request = format!("GET /api/studio HTTP/1.1\r\nHost: localhost:{}\r\nConnection: close\r\n\r\n", port());
    let mut answer = Vec::new();
    let _ = stream.write_all(request.as_bytes());
    let _ = stream.read_to_end(&mut answer);
    if String::from_utf8_lossy(&answer).contains(r#""app":"style-studio""#) { Port::StyleStudio } else { Port::SomethingElse }
}

fn start_server(app: &AppHandle) -> Result<Child, Box<dyn std::error::Error>> {
    let folder = app.path().resource_dir()?.join("server");
    let home = app.path().home_dir()?;
    let logs = home.join("Library/Logs");
    std::fs::create_dir_all(&logs)?;
    let log = File::create(logs.join("Style Studio.log"))?;

    // Apps opened from the Dock don't get the terminal's PATH, so add the places
    // git, gh and node are usually installed. The bundled Node is the fallback.
    let mut path = vec![PathBuf::from("/opt/homebrew/bin"), "/usr/local/bin".into(), home.join(".local/bin")];
    path.extend(std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()));
    path.push(folder.join("bin"));

    Ok(Command::new(folder.join("bin/node"))
        .arg(folder.join("start.mjs"))
        .current_dir(&folder)
        .env("PATH", std::env::join_paths(path)?)
        .env("PORT", port().to_string())
        .env("HOSTNAME", "localhost")
        .env("NODE_ENV", "production")
        .stdin(Stdio::piped())
        .stdout(log.try_clone()?)
        .stderr(log)
        .spawn()?)
}

/// Starts the server unless one is already running (`npm run studio`), then shows it.
fn connect(app: &AppHandle) -> Result<(), &'static str> {
    match look() {
        Port::StyleStudio => {}
        Port::SomethingElse => return Err("busy"),
        Port::Free => {
            let child = start_server(app).map_err(|e| {
                eprintln!("{e}");
                "failed"
            })?;
            *app.state::<Server>().0.lock().unwrap() = Some(child);
            let started = Instant::now();
            while !matches!(look(), Port::StyleStudio) {
                let stopped = app.state::<Server>().0.lock().unwrap().as_mut().is_none_or(|c| !matches!(c.try_wait(), Ok(None)));
                if stopped || started.elapsed() > Duration::from_secs(30) {
                    return Err("failed");
                }
                thread::sleep(Duration::from_millis(100));
            }
        }
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.navigate(address());
    }
    Ok(())
}

fn open_in_browser(url: &Url) {
    if matches!(url.scheme(), "http" | "https") {
        let _ = Command::new("/usr/bin/open").arg(url.as_str()).spawn().map(|mut c| c.wait());
    }
}

fn main() {
    tauri::Builder::default()
        .manage(Server(Mutex::new(None)))
        .menu(|app| {
            // No Undo item: Command-Z has to reach the page, which has its own undo.
            let about = AboutMetadata { version: Some(app.package_info().version.to_string()), ..Default::default() };
            MenuBuilder::new(app)
                .item(&SubmenuBuilder::new(app, "Style Studio").about(Some(about)).separator().hide().hide_others().show_all().separator().quit().build()?)
                .item(&SubmenuBuilder::new(app, "Edit").cut().copy().paste().select_all().build()?)
                .item(
                    &SubmenuBuilder::new(app, "View")
                        .item(&MenuItemBuilder::with_id("reload", "Reload").accelerator("Cmd+R").build(app)?)
                        .item(&MenuItemBuilder::with_id("browser", "Open in Browser").build(app)?)
                        .separator()
                        .fullscreen()
                        .build()?,
                )
                .item(&SubmenuBuilder::new(app, "Window").minimize().maximize().separator().close_window().build()?)
                .build()
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "reload" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.reload();
                }
            }
            "browser" => open_in_browser(&address()),
            _ => {}
        })
        .setup(|app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Style Studio")
                .inner_size(1440.0, 900.0)
                .min_inner_size(900.0, 600.0)
                .on_new_window(|url, _| {
                    open_in_browser(&url);
                    NewWindowResponse::Deny
                })
                .build()?;
            let app = app.handle().clone();
            thread::spawn(move || {
                if let Err(why) = connect(&app) {
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.eval(format!("window.problem = '{why}'; window.showProblem?.()"));
                    }
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Style Studio couldn't start");
}
