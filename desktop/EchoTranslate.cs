using System;
using System.IO;
using System.Diagnostics;
using System.Drawing;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using NAudio.Wave;

[assembly:System.Reflection.AssemblyTitle("EchoTranslate")]
[assembly:System.Reflection.AssemblyProduct("EchoTranslate")]
[assembly:System.Reflection.AssemblyVersion("2.0.0.0")]

sealed class EchoTranslate : Form {
    readonly string root=AppDomain.CurrentDomain.BaseDirectory;
    readonly WebView2 view=new WebView2();
    readonly string token=Guid.NewGuid().ToString("N");
    Process server;
    WasapiLoopbackCapture loop;
    Rectangle normalBounds;
    double scale=1;
    int Px(int logical) {return (int)Math.Round(logical*scale);}
    bool maximized, closing, settingsOpen;
    string origin;

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [STAThread] static void Main() {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new EchoTranslate());
    }

    EchoTranslate() {
        Text="EchoTranslate  ·  中英翻译与实时字幕";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition=FormStartPosition.CenterScreen;
        var area=Screen.PrimaryScreen.WorkingArea;
        using(var graphics=Graphics.FromHwnd(IntPtr.Zero))scale=graphics.DpiX/96.0;
        MinimumSize=new Size(Math.Min(Px(630),area.Width),Math.Min(Px(450),area.Height));
        Size=new Size(Math.Min(Px(1170),area.Width),Math.Min(Px(865),area.Height));
        BackColor=Color.FromArgb(246,248,253);
        view.Dock=DockStyle.Fill;
        Controls.Add(view);
        Shown+=Start;
        FormClosing+=delegate {
            closing=true;
            StopAudio();
            if(server!=null && !server.HasExited) server.StandardInput.Close();
        };
    }

    ProcessStartInfo Node(string args) {
        var start=new ProcessStartInfo(Path.Combine(root,"node.exe"),args);
        start.WorkingDirectory=root;
        start.UseShellExecute=false;
        start.CreateNoWindow=true;
        start.RedirectStandardInput=true;
        start.RedirectStandardOutput=true;
        start.RedirectStandardError=true;
        start.StandardErrorEncoding=Encoding.UTF8;
        start.EnvironmentVariables.Remove("NODE_OPTIONS");
        start.EnvironmentVariables.Remove("NODE_PATH");
        return start;
    }

    async void Start(object sender,EventArgs args) {
        try {
            var info=Node("server.mjs --desktop");
            info.EnvironmentVariables["ECHO_SESSION"]=token;
            server=Process.Start(info);
            server.BeginErrorReadLine();
            var ready=server.StandardOutput.ReadLineAsync();
            if(await Task.WhenAny(ready,Task.Delay(25000))!=ready) throw new Exception();
            origin=await ready;
            if(closing) return;
            Uri url;
            if(!Uri.TryCreate(origin,UriKind.Absolute,out url) || url.Scheme!="http" || url.Host!="127.0.0.1") throw new Exception();
            var data=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"EchoTranslate","WebView2");
            var env=await CoreWebView2Environment.CreateAsync(null,data);
            if(closing) return;
            await view.EnsureCoreWebView2Async(env);
            var core=view.CoreWebView2;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.AddWebResourceRequestedFilter(origin+"/*",CoreWebView2WebResourceContext.All);
            core.WebResourceRequested+=(s,e)=>{
                if(e.Request.Uri.StartsWith(origin+"/",StringComparison.Ordinal))
                    e.Request.Headers.SetHeader("X-Echo-Session",token);
            };
            core.NavigationStarting+=(s,e)=>{
                if(e.Uri!=origin+"/"){ e.Cancel=true; return; }
                StopAudio();
                if(TopMost) Compact(false);
            };
            core.NewWindowRequested+=(s,e)=>e.Handled=true;
            core.WebMessageReceived+=(s,e)=>{
                if(e.Source!=origin+"/") return;
                switch(e.TryGetWebMessageAsString()) {
                    case "compact": Compact(true); break;
                    case "restore": Compact(false); break;
                    case "configure": Configure(); break;
                    case "audio-start": StartAudio(); break;
                    case "audio-stop": StopAudio(); break;
                }
            };
            core.Navigate(origin+"/");
        } catch(WebView2RuntimeNotFoundException) {
            Fail("请先安装 Microsoft Edge WebView2 运行时，然后重新打开。");
        } catch(Exception) {
            Fail("无法启动本机翻译服务或桌面窗口。请确认已经完整解压，且当前用户可以写入本机应用数据目录。");
        }
    }

    void Fail(string message) {
        if(closing)return;
        MessageBox.Show(this,message,"EchoTranslate",MessageBoxButtons.OK,MessageBoxIcon.Error);
        Close();
    }

    void Compact(bool on) {
        if(on==TopMost)return;
        if(on){
            maximized=WindowState==FormWindowState.Maximized;
            WindowState=FormWindowState.Normal;
            normalBounds=Bounds;
            var area=Screen.FromControl(this).WorkingArea;
            MinimumSize=new Size(Px(390),Px(177));
            Size=new Size(Math.Min(Px(820),area.Width),Px(252));
            Location=new Point(area.Left+(area.Width-Width)/2,area.Bottom-Height-Px(35));
        } else {
            MinimumSize=new Size(Math.Min(Px(630),normalBounds.Width),Math.Min(Px(450),normalBounds.Height));
            Bounds=normalBounds;
            if(maximized)WindowState=FormWindowState.Maximized;
        }
        TopMost=on;
    }

    async void Configure(){
        if(settingsOpen)return;
        settingsOpen=true;
        try {
            using(var p=Process.Start(Node("configure.mjs"))){
                p.StandardInput.Close();
                string message=await p.StandardError.ReadToEndAsync();
                await Task.Run(()=>p.WaitForExit());
                if(closing)return;
                if(p.ExitCode!=0)MessageBox.Show(this,message.Length>0 && message.Length<150 ? message : "请检查配置程序。","配置失败");
                view.CoreWebView2.PostWebMessageAsString("configured");
            }
        } catch { if(!closing)MessageBox.Show(this,"无法打开密钥管理窗口。"); }
        finally{settingsOpen=false;}
    }

    // WASAPI 只读取默认播放设备。把多声道混为单声道，按采样时间积分到 16 kHz。
    void StartAudio(){
        StopAudio();
        try{
            var source=new WasapiLoopbackCapture();
            loop=source;
            var format=source.WaveFormat;
            var ext=format as WaveFormatExtensible;
            if(ext!=null)format=ext.ToStandardWaveFormat();
            bool floating=format.Encoding==WaveFormatEncoding.IeeeFloat && format.BitsPerSample==32;
            if(!floating && !(format.Encoding==WaveFormatEncoding.Pcm && format.BitsPerSample==16))throw new Exception();
            double phase=0,sum=0;
            source.DataAvailable+=(s,e)=>{
                var output=new float[(int)Math.Ceiling(e.BytesRecorded/(double)format.BlockAlign*16000/format.SampleRate)+1];
                int samples=0;
                for(int i=0;i+format.BlockAlign<=e.BytesRecorded;i+=format.BlockAlign){
                    double value=0;
                    for(int c=0;c<format.Channels;c++)
                        value+=floating?BitConverter.ToSingle(e.Buffer,i+4*c):BitConverter.ToInt16(e.Buffer,i+2*c)/32768.0;
                    value/=format.Channels;
                    double left=16000;
                    while(left>0){
                        double weight=Math.Min(left,format.SampleRate-phase);
                        sum+=value*weight;
                        left-=weight;phase+=weight;
                        if(phase>=format.SampleRate){
                            output[samples++]=(float)(sum/format.SampleRate);
                            phase=0;sum=0;
                        }
                    }
                }
                if(samples==0 || closing)return;
                var data=new byte[samples*4];
                Buffer.BlockCopy(output,0,data,0,data.Length);
                string message="pcm:"+Convert.ToBase64String(data);
                Dispatch(source,()=>view.CoreWebView2.PostWebMessageAsString(message));
            };
            source.RecordingStopped+=(s,e)=>Dispatch(source,()=>{
                StopAudio();view.CoreWebView2.PostWebMessageAsString("audio-error");
            });
            source.StartRecording();
            view.CoreWebView2.PostWebMessageAsString("audio-ready");
        } catch {
            StopAudio();
            view.CoreWebView2.PostWebMessageAsString("audio-error");
        }
    }

    void Dispatch(WasapiLoopbackCapture source,Action action){
        if(closing || loop!=source)return;
        try{BeginInvoke((Action)(()=>{if(!closing && loop==source)action();}));}
        catch(InvalidOperationException){}
    }

    void StopAudio(){
        var previous=loop;
        loop=null;
        if(previous!=null) previous.Dispose();
    }
}
