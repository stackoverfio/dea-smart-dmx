#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    io::{BufRead, BufReader},
    process::{ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Mutex,
    },
    thread,
    time::Duration,
};
use tauri::{
    menu::MenuBuilder,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

#[derive(Default)]
struct Controller {
    input: Mutex<Option<ChildStdin>>,
    confirming: AtomicBool,
    exited: AtomicBool,
}

fn open(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("console") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn quit(app: &AppHandle) {
    let state = app.state::<Controller>();
    if state.confirming.swap(true, Ordering::SeqCst) {
        return;
    }
    let handle = app.clone();
    app.dialog()
        .message("Arrestare il controller e chiudere DEA Smart DMX?")
        .title("Arresto del motore")
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Arresta".into(),
            "Annulla".into(),
        ))
        .show(move |ok| {
            let state = handle.state::<Controller>();
            if ok {
                // EOF requests a safe shutdown. The supervisor waits for SQLite to close.
                state.input.lock().unwrap().take();
            } else {
                state.confirming.store(false, Ordering::SeqCst);
            }
        });
}

fn launch(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let runtime = app.path().resource_dir()?.join("runtime");
    let data = app.path().app_local_data_dir()?.join("controller");
    let mut cmd = Command::new(runtime.join(if cfg!(windows) { "node.exe" } else { "node" }));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = cmd
        .current_dir(&runtime)
        .arg("desktop/controller.mjs")
        .arg(&data)
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let output = child.stdout.take().unwrap();
    *app.state::<Controller>().input.lock().unwrap() = child.stdin.take();
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        for line in BufReader::new(output).lines().map_while(Result::ok) {
            if let Ok(value) = serde_json::from_str::<serde_json::Value>(&line) {
                if let Some(url) = value["desktop"].as_str() {
                    let _ = tx.send(url.to_owned());
                }
            }
        }
    });
    let handle = app.clone();
    thread::spawn(move || {
        let result = child.wait();
        let ok = result.as_ref().is_ok_and(|s| s.success());
        let state = handle.state::<Controller>();
        state.exited.store(true, Ordering::SeqCst);
        #[cfg(windows)]
        if result.is_ok_and(|status| status.code() == Some(42)) {
            // Only the local controller can request this after verification and SQLite shutdown.
            if Command::new(data.join("DEA-Update.exe")).spawn().is_err() {
                handle.dialog().message("Impossibile avviare l’aggiornamento. Riapri DEA Smart DMX e riprova.").blocking_show();
                handle.exit(1);
                return;
            }
            handle.exit(0);
            return;
        }
        if !ok || state.input.lock().unwrap().is_some() {
            handle.dialog().message("Controller interrotto. Verifica spazio e permessi della cartella dati, poi riapri DEA Smart DMX.").blocking_show();
        }
        handle.exit(if ok { 0 } else { 1 });
    });
    // WebView2 window creation must happen outside the event callback on Windows.
    let handle = app.clone();
    thread::spawn(move || {
        let Ok(address) = rx.recv_timeout(Duration::from_secs(25)) else {
            if !handle.state::<Controller>().exited.load(Ordering::SeqCst) {
                handle
                    .dialog()
                    .message("Il motore non risponde all’avvio.")
                    .blocking_show();
                handle.state::<Controller>().input.lock().unwrap().take();
            }
            return;
        };
        let url: tauri::Url = address.parse().unwrap();
        let origin = url.origin();
        if WebviewWindowBuilder::new(&handle, "console", WebviewUrl::External(url))
            .title(concat!("DEA Smart DMX · Desktop ", env!("CARGO_PKG_VERSION")))
            .inner_size(1280., 800.)
            .min_inner_size(800., 540.)
            .on_navigation(move |next| next.origin() == origin)
            .build()
            .is_err()
        {
            handle
                .dialog()
                .message("Impossibile aprire la console. Controlla la WebView del sistema.")
                .blocking_show();
            handle.state::<Controller>().input.lock().unwrap().take();
        }
    });
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| open(app)))
        .plugin(tauri_plugin_dialog::init())
        .manage(Controller::default())
        .setup(|app| {
            let menu = MenuBuilder::new(app)
                .text("open", "Mostra DEA Smart DMX")
                .separator()
                .text("stop", "Arresta e chiudi…")
                .build()?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("DEA Smart DMX · Desktop")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open" => open(app),
                    "stop" => quit(app),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        open(tray.app_handle());
                    }
                })
                .build(app)?;
            if let Err(error) = launch(app.handle()) {
                app.state::<Controller>()
                    .exited
                    .store(true, Ordering::SeqCst);
                let handle = app.handle().clone();
                app.dialog()
                    .message(format!("Avvio del runtime non riuscito. {error}"))
                    .show(move |_| handle.exit(1));
            }
            Ok(())
        })
        .on_window_event(|w, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("Desktop")
        .run(|app, event| {
            if let RunEvent::ExitRequested { api, .. } = event {
                if !app.state::<Controller>().exited.load(Ordering::SeqCst) {
                    api.prevent_exit();
                    quit(app);
                }
            }
        });
}
