use crate::windows::{Job, CREATE_NO_WINDOW};
use reqwest::blocking::{Client, Response};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::env;
use std::fs::{self, File, OpenOptions};
use std::io::{self, BufRead, BufReader, Write};
use std::net::{Ipv4Addr, TcpListener};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;

const DEFAULT_PORT: u16 = 4387;
const PLANNED_RELOAD_EXIT_CODE: i32 = 75;
const START_TIMEOUT: Duration = Duration::from_secs(10);
const STOP_TIMEOUT: Duration = Duration::from_secs(2);
const CHILD_POLL: Duration = Duration::from_millis(100);

#[derive(Clone)]
pub struct LocalHttp(Client);

impl LocalHttp {
    pub fn new() -> Result<Self> {
        Ok(Self(
            Client::builder()
                .no_proxy()
                .redirect(reqwest::redirect::Policy::none())
                .connect_timeout(Duration::from_secs(1))
                .build()?,
        ))
    }

    pub fn get<T: DeserializeOwned>(&self, origin: &str, path: &str) -> Result<T> {
        decode(
            self.0
                .get(format!("{origin}{path}"))
                .timeout(Duration::from_secs(50))
                .send()?,
        )
    }

    pub fn update_l10n(&self, origin: &str) -> Result<L10nStatus> {
        decode(
            self.0
                .post(format!("{origin}/api/l10n/update"))
                .timeout(Duration::from_secs(180))
                .json(&serde_json::json!({ "mode": "bundle" }))
                .send()?,
        )
    }

    pub fn capture_game_item(
        &self,
        origin: &str,
        token: &str,
        text: &str,
    ) -> Result<CapturedGameItem> {
        let response = self
            .0
            .post(format!("{origin}/api/game-items/capture"))
            .header("X-Server-Token", token)
            .timeout(Duration::from_secs(8))
            .json(&serde_json::json!({ "text": text }))
            .send()?;
        if !response.status().is_success() {
            return Err(format!("游戏装备导入返回 HTTP {}", response.status()).into());
        }
        Ok(response.json::<CapturedGameItem>()?)
    }

    fn shutdown(&self, origin: &str, token: &str, timeout: Duration) {
        let _ = self
            .0
            .post(format!("{origin}/api/shutdown"))
            .header("X-Server-Token", token)
            .timeout(timeout)
            .send();
    }
}

fn decode<T: DeserializeOwned>(response: Response) -> Result<T> {
    let status = response.status();
    if !status.is_success() {
        #[derive(Deserialize)]
        struct ApiError {
            error: String,
        }
        let message = response
            .json::<ApiError>()
            .map(|error| error.error)
            .unwrap_or_else(|_| format!("本地服务返回 HTTP {status}"));
        return Err(message.into());
    }
    Ok(response.json()?)
}

#[derive(Deserialize)]
pub struct CapturedGameItem {
    pub id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PobStatus {
    pub service: String,
    pub installed: bool,
    pub engine: bool,
    pub version: Option<String>,
    pub setup_message: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct L10nStatus {
    pub patch: Option<String>,
    pub slug_count: Option<u64>,
    pub source: Option<String>,
}

#[derive(Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub pob4agents2_dir: Option<PathBuf>,
}

impl Settings {
    pub fn load(data: &Path) -> Result<Self> {
        match fs::read(data.join("launcher.json")) {
            Ok(bytes) => Ok(serde_json::from_slice(&bytes)?),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Self::default()),
            Err(error) => Err(error.into()),
        }
    }

    pub fn save(&self, data: &Path) -> Result<()> {
        let pending = data.join("launcher.json.tmp");
        File::create(&pending)?.write_all(&serde_json::to_vec_pretty(self)?)?;
        fs::rename(pending, data.join("launcher.json"))?;
        Ok(())
    }
}

pub fn has_pob_executable(directory: &Path) -> bool {
    directory.join("bin/pob2.exe").is_file() || directory.join("pob2.exe").is_file()
}

pub struct Paths {
    pub data: PathBuf,
    root: PathBuf,
    node: PathBuf,
}

impl Paths {
    pub fn new(resource_dir: &Path, fallback_data_dirs: &[PathBuf]) -> Result<Self> {
        let mut data_dirs = Vec::new();
        if let Some(local_app_data) = env::var_os("LOCALAPPDATA") {
            data_dirs.push(PathBuf::from(local_app_data).join("poe2_Web"));
        }
        data_dirs.extend(fallback_data_dirs.iter().cloned());
        if let Some(roaming_app_data) = env::var_os("APPDATA") {
            data_dirs.push(PathBuf::from(roaming_app_data).join("poe2_Web"));
        }
        data_dirs.push(env::temp_dir().join("poe2_Web"));
        let data = writable_data_dir(data_dirs)?;
        let payload = resource_dir.join("payload");
        let mut root = payload.join("web");
        let mut node = payload.join("node.exe");
        if cfg!(debug_assertions) {
            if let Some(dev) = env::var_os("POE2_WEB_DESKTOP_DEV_ROOT") {
                let dev = PathBuf::from(dev);
                root = dev.clone();
                node = dev.join("desktop/src-tauri/payload/node.exe");
            }
        }
        Ok(Self { data, root, node })
    }

    pub fn log(&self, message: &str) {
        if let Ok(mut file) = OpenOptions::new()
            .create(true)
            .append(true)
            .open(self.data.join("launcher.log"))
        {
            let _ = writeln!(file, "{message}");
        }
    }
}

fn writable_data_dir(candidates: impl IntoIterator<Item = PathBuf>) -> Result<PathBuf> {
    let mut failures = Vec::new();
    for directory in candidates {
        let result = (|| -> io::Result<()> {
            fs::create_dir_all(&directory)?;
            let probe = directory.join(format!(".write-check-{}.tmp", std::process::id()));
            let mut file = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&probe)?;
            file.write_all(b"ok")?;
            drop(file);
            fs::remove_file(probe)?;
            Ok(())
        })();
        match result {
            Ok(()) => return Ok(directory),
            Err(error) => failures.push(format!("{} ({error})", directory.display())),
        }
    }
    Err(format!(
        "无法创建可写的本地数据目录。尝试路径：{}",
        failures.join("；")
    )
    .into())
}

#[derive(Deserialize)]
struct Ready {
    origin: String,
    port: u16,
    pid: u32,
}

pub enum ServiceExit {
    PlannedReload { preferred_port: u16 },
    Unexpected,
}

pub struct Service {
    pub origin: String,
    pub port: u16,
    token: String,
    child: Child,
    _job: Job,
}

impl Service {
    pub fn start(paths: &Paths, settings: &Settings, preferred_port: Option<u16>) -> Result<Self> {
        // Never adopt a service already running on the preferred port.
        let port = choose_port(preferred_port.unwrap_or(DEFAULT_PORT))?;
        match Self::start_on_port(paths, settings, port) {
            Err(_) if TcpListener::bind((Ipv4Addr::LOCALHOST, port)).is_err() => {
                Self::start_on_port(paths, settings, choose_port(0)?)
            }
            result => result,
        }
    }

    fn start_on_port(paths: &Paths, settings: &Settings, port: u16) -> Result<Self> {
        let entry = paths.root.join("server.mjs");
        if !paths.node.is_file() || !entry.is_file() {
            return Err(format!(
                "找不到本地运行文件。\n{}\n{}",
                paths.node.display(),
                entry.display()
            )
            .into());
        }

        let origin = format!("http://127.0.0.1:{port}");
        let mut random = [0u8; 32];
        getrandom::fill(&mut random).map_err(|error| io::Error::other(error.to_string()))?;
        let token: String = random.iter().map(|byte| format!("{byte:02x}")).collect();
        let job = Job::new()?;
        let log_path = paths.data.join("server.log");
        File::create(&log_path)?;
        let append_log = || OpenOptions::new().append(true).open(&log_path);
        let mut stdout_log = append_log()?;
        let mut command = Command::new(&paths.node);
        command
            .arg(entry)
            .current_dir(&paths.root)
            .env("POB_GUIDE_PORT", port.to_string())
            .env("POE2_WEB_DATA_DIR", &paths.data)
            .env("POE2_SHUTDOWN_TOKEN", &token)
            .env("POE2_NATIVE_CAPTURE", "1")
            .env("POE2_ITEM_HOTKEY", "Ctrl+Alt+F9")
            .env("POE2_DESKTOP_VERSION", env!("CARGO_PKG_VERSION"))
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(append_log()?)
            .creation_flags(CREATE_NO_WINDOW);
        if let Some(directory) = &settings.pob4agents2_dir {
            command.env("POB4AGENTS2_DIR", directory);
        }
        let mut child = command.spawn()?;
        if let Err(error) = job.assign(&child) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(error.into());
        }

        let stdout = child.stdout.take().expect("piped stdout");
        let (ready_tx, ready_rx) = mpsc::channel();
        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut line = Vec::new();
            while let Ok(count) = reader.read_until(b'\n', &mut line) {
                if count == 0 {
                    break;
                }
                let _ = stdout_log.write_all(&line);
                if let Some(payload) = line.strip_prefix(b"READY ") {
                    if let Ok(ready) = serde_json::from_slice::<Ready>(payload) {
                        let _ = ready_tx.send(ready);
                    }
                }
                line.clear();
            }
        });

        let mut service = Self {
            origin,
            port,
            token,
            child,
            _job: job,
        };
        service.wait_ready(port, ready_rx)?;
        paths.log(&format!(
            "本地服务已就绪 {} (PID {})",
            service.origin,
            service.child.id()
        ));
        Ok(service)
    }

    fn wait_ready(&mut self, port: u16, ready: mpsc::Receiver<Ready>) -> Result<()> {
        let deadline = Instant::now() + START_TIMEOUT;
        while Instant::now() < deadline {
            if let Some(status) = self.child.try_wait()? {
                return Err(format!("本地服务提前退出（{status}）").into());
            }
            match ready.recv_timeout(CHILD_POLL) {
                Ok(value)
                    if value.port == port
                        && value.origin == self.origin
                        && value.pid == self.child.id() =>
                {
                    return Ok(())
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    return Err("本地服务关闭了启动输出".into())
                }
                _ => {}
            }
        }
        Err("10 秒内未收到本地服务的 READY 握手".into())
    }

    pub fn capture_token(&self) -> &str {
        &self.token
    }

    fn exited(&mut self) -> bool {
        self.poll_exit().is_some()
    }

    pub fn poll_exit(&mut self) -> Option<ServiceExit> {
        match self.child.try_wait() {
            Ok(None) => None,
            Ok(Some(status)) if status.code() == Some(PLANNED_RELOAD_EXIT_CODE) => {
                // READY already confirmed the port that RELOAD repeats.
                Some(ServiceExit::PlannedReload {
                    preferred_port: self.port,
                })
            }
            _ => Some(ServiceExit::Unexpected),
        }
    }

    pub fn stop(mut self, http: &LocalHttp, paths: &Paths) {
        if self.exited() {
            return;
        }
        let deadline = Instant::now() + STOP_TIMEOUT;
        http.shutdown(&self.origin, &self.token, STOP_TIMEOUT);
        while !self.exited() {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                paths.log("本地服务未在 2 秒内退出，已强制结束 Node");
                let _ = self.child.kill();
                let _ = self.child.wait();
                return;
            }
            thread::sleep(remaining.min(Duration::from_millis(25)));
        }
        paths.log("本地服务已正常退出");
    }
}

impl Drop for Service {
    fn drop(&mut self) {
        if !self.exited() {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }
}

fn choose_port(preferred: u16) -> io::Result<u16> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, preferred))
        .or_else(|_| TcpListener::bind((Ipv4Addr::LOCALHOST, 0)))?;
    Ok(listener.local_addr()?.port())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn falls_back_when_the_primary_data_directory_is_not_a_directory() -> Result<()> {
        let root = tempfile::tempdir()?;
        let blocked = root.path().join("blocked");
        File::create(&blocked)?;
        let fallback = root.path().join("fallback");

        let selected = writable_data_dir([blocked, fallback.clone()])?;

        assert_eq!(selected, fallback);
        assert!(selected.is_dir());
        assert!(!selected
            .join(format!(".write-check-{}.tmp", std::process::id()))
            .exists());
        Ok(())
    }

    #[test]
    fn exit_75_reuses_the_listening_port_or_falls_back_when_taken() -> Result<()> {
        let data = tempfile::tempdir()?;
        let payload = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("payload");
        let paths = Paths {
            data: data.path().into(),
            root: data.path().into(),
            node: payload.join("node.exe"),
        };
        fs::write(
            paths.root.join("server.mjs"),
            r#"import { createServer } from 'node:http';
const port = Number(process.env.POB_GUIDE_PORT);
const origin = `http://127.0.0.1:${port}`;
const server = createServer((request, response) => {
  response.setHeader('Connection', 'close');
  response.end('{}');
  if (request.url === '/reload') {
    console.log('RELOAD ' + JSON.stringify({ reason: 'app-update', version: '0.2.1', preferredPort: port }));
    server.close(() => process.exit(75));
  } else if (request.url === '/api/shutdown') {
    server.close(() => process.exit(0));
  }
});
server.listen(port, '127.0.0.1', () => {
  console.log('READY ' + JSON.stringify({ port, origin, pid: process.pid }));
});"#,
        )?;

        let http = LocalHttp::new()?;
        let settings = Settings::default();
        let mut running = Service::start(&paths, &settings, Some(0))?;
        let original_port = running.port;
        for occupied in [false, true] {
            let _: serde_json::Value = http.get(&running.origin, "/reload")?;
            let deadline = Instant::now() + Duration::from_secs(3);
            let preferred_port = loop {
                match running.poll_exit() {
                    Some(ServiceExit::PlannedReload { preferred_port }) => break preferred_port,
                    Some(ServiceExit::Unexpected) => panic!("exit 75 was reported as a crash"),
                    None => {
                        assert!(Instant::now() < deadline, "Node did not exit for reload");
                        thread::sleep(Duration::from_millis(20));
                    }
                }
            };
            assert_eq!(preferred_port, original_port);
            let _occupant = if occupied {
                Some(TcpListener::bind((Ipv4Addr::LOCALHOST, preferred_port))?)
            } else {
                None
            };
            running = Service::start(&paths, &settings, Some(preferred_port))?;
            assert_eq!(running.port != preferred_port, occupied);
        }
        running.stop(&http, &paths);
        Ok(())
    }

    #[test]
    fn starts_the_web_payload_and_stops_the_owned_node() -> Result<()> {
        let data = tempfile::tempdir()?;
        let payload = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("payload");
        let paths = Paths {
            data: data.path().into(),
            root: payload.join("web"),
            node: payload.join("node.exe"),
        };
        let occupied = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
        let port = occupied.local_addr()?.port();
        let fallback = choose_port(port)?;
        assert_ne!(fallback, port);

        let settings = Settings {
            pob4agents2_dir: Some(data.path().join("missing-pob")),
        };
        settings.save(&paths.data)?;
        assert_eq!(
            Settings::load(&paths.data)?.pob4agents2_dir,
            settings.pob4agents2_dir
        );
        let http = LocalHttp::new()?;
        let service = Service::start_on_port(&paths, &settings, fallback)?;
        let status: PobStatus = http.get(&service.origin, "/api/status")?;
        assert_eq!(status.service, "pob2-guide");
        assert!(!status.installed);
        let l10n: L10nStatus = http.get(&service.origin, "/api/l10n/status")?;
        assert!(l10n.slug_count.unwrap_or_default() > 0);
        assert!(paths
            .data
            .join(format!(".server-state-{fallback}.json"))
            .is_file());
        let response = http
            .0
            .post(format!("{}/api/shutdown", service.origin))
            .header("X-Server-Token", "wrong-token")
            .send()?;
        assert_eq!(response.status(), 403);

        service.stop(&http, &paths);
        assert!(fs::read_to_string(paths.data.join("launcher.log"))?.contains("已正常退出"));
        assert!(TcpListener::bind((Ipv4Addr::LOCALHOST, fallback)).is_ok());
        assert!(TcpListener::bind((Ipv4Addr::LOCALHOST, port)).is_err());
        Ok(())
    }
}
