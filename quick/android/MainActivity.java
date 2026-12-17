package app.ebk.fastentry;

import android.app.Activity;
import android.content.Intent;
import android.content.ClipData;
import android.provider.MediaStore;
import java.io.IOException;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.util.ArrayList;

public final class MainActivity extends Activity {
    private static final String START = Site.ORIGIN + "/quick/#add";
    private static final Uri ORIGIN = Uri.parse(Site.ORIGIN);
    private WebView web;
    private Button retry;
    private ValueCallback<Uri[]> pending;
    private Uri capture;
    private static final int CAMERA = 8, PHOTOS = 7;
    private static final int GRANTS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    private boolean trusted(Uri url) {
        return ORIGIN.getScheme().equals(url.getScheme()) && ORIGIN.getAuthority().equals(url.getAuthority());
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        CaptureProvider.clean(this);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.WHITE);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((v,w) -> {
                android.graphics.Insets inset = w.getInsets(WindowInsets.Type.systemBars() |
                        WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(inset.left, inset.top, inset.right, inset.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        web = new WebView(this);
        frame.addView(web);
        retry = new Button(this);
        retry.setText("无法连接记账服务，请检查局域网和版本。点此重试");
        retry.setVisibility(View.GONE);
        retry.setOnClickListener(v -> web.loadUrl(START));
        frame.addView(retry, new FrameLayout.LayoutParams(-2,-2,Gravity.CENTER));
        setContentView(frame);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSaveFormData(false);
        s.setTextZoom(100);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !trusted(r.getUrl());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r) {
                String scheme = r.getUrl().getScheme();
                if (("http".equals(scheme) || "https".equals(scheme)) && !trusted(r.getUrl()))
                    return new WebResourceResponse("text/plain","UTF-8",null);
                return null;
            }
            @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){
                retry.setVisibility(View.GONE);
                web.setVisibility(View.VISIBLE);
            }
            @Override public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError err){
                if(req.isForMainFrame()) failed();
            }
            @Override public void onReceivedHttpError(WebView v,WebResourceRequest req,WebResourceResponse err){
                if(req.isForMainFrame() && err.getStatusCode()>=400) failed();
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params){
                if (v.getUrl()==null || !trusted(Uri.parse(v.getUrl()))) return false;
                if (pending != null) { cb.onReceiveValue(null); return true; }
                pending=cb;
                if (params.isCaptureEnabled() && v.getUrl().startsWith(Site.ORIGIN + "/quick/")) {
                    try {
                        capture = CaptureProvider.create(MainActivity.this);
                        Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                                .putExtra(MediaStore.EXTRA_OUTPUT, capture).addFlags(GRANTS);
                        camera.setClipData(ClipData.newRawUri("receipt", capture));
                        startActivityForResult(camera, CAMERA);
                    } catch (IOException | RuntimeException ex) {
                        finishCamera(false);
                        Toast.makeText(MainActivity.this, "无法打开相机，请从相册添加", Toast.LENGTH_SHORT).show();
                    }
                    return true;
                }
                Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*")
                        .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
                try { startActivityForResult(pick,PHOTOS); }
                catch(Exception e){pending.onReceiveValue(null);pending=null;}
                return true;
            }
        });
        web.loadUrl(START);
    }

    private void failed(){
        web.setVisibility(View.INVISIBLE);
        retry.setVisibility(View.VISIBLE);
    }

    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        setIntent(intent);
        String u=web.getUrl();
        if(u!=null && u.startsWith(Site.ORIGIN+"/quick/"))
            web.evaluateJavascript("(()=>{if(document.querySelector('dialog[open]'))return;"
                + "location.hash='add';requestAnimationFrame(()=>document.querySelector('.composer textarea')?.focus())})()",null);
        else if(u!=null && u.startsWith(Site.ORIGIN+"/desktop"))
            web.evaluateJavascript("(()=>{if(document.querySelector('.v-dialog.v-overlay--active,.transaction-edit-amount'))return;if(document.querySelector('.quick-pages'))location.assign('/quick/#add');else sessionStorage.setItem('quick-target','add')})()",null);
        else web.loadUrl(START);
    }

    private void finishCamera(boolean ok) {
        Uri photo = capture;
        capture = null;
        if (photo != null) {
            revokeUriPermission(photo, GRANTS);
            java.io.File file = CaptureProvider.file(this, photo);
            if (!ok || file.length() == 0) { file.delete(); photo = null; }
        }
        ValueCallback<Uri[]> cb = pending;
        pending = null;
        if (cb != null) cb.onReceiveValue(photo == null ? null : new Uri[]{ photo });
    }

    @Override protected void onActivityResult(int code,int result,Intent data) {
        super.onActivityResult(code,result,data);
        if(code==CAMERA) { finishCamera(result==RESULT_OK); return; }
        if(code!=PHOTOS || pending==null)return;
        ArrayList<Uri> files=new ArrayList<>();
        if(result==RESULT_OK && data!=null){
            android.content.ClipData clip=data.getClipData();
            if(clip!=null){
                for(int i=0;i<clip.getItemCount() && i<3;i++)addImage(files,clip.getItemAt(i).getUri());
            }else addImage(files,data.getData());
        }
        pending.onReceiveValue(files.isEmpty()?null:files.toArray(new Uri[0]));
        pending=null;
    }

    private void addImage(ArrayList<Uri> files,Uri uri){
        try{
            if(uri==null || !"content".equals(uri.getScheme()))return;
            String type=getContentResolver().getType(uri);
            if(type!=null && type.startsWith("image/"))files.add(uri);
        }catch(SecurityException ignored){}
    }

    @Override public void onBackPressed(){
        String url=web.getUrl();
        if(url!=null && url.startsWith(Site.ORIGIN+"/quick/")){
            web.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');"
                + "if(d){if(!d.querySelector('footer button:disabled')&&d.dispatchEvent(new Event('cancel',{cancelable:true})))d.close();return true}"
                + "const mask=document.querySelector('.ebq-mask');if(mask?.getClientRects().length){mask.click();return true}"
                + "const frame=document.querySelector('.native-workspace iframe')?.contentDocument;"
                + "if(frame?.querySelector('.v-dialog.v-overlay--active')){frame.defaultView.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return true}"
                + "const back=frame?.querySelector('.ebq-caption button')||document.querySelector('.ebq-back');"
                + "if(back){back.click();return true}"
                + "if(location.hash!=='#add'){location.hash='add';return true}return false})()",
                handled->{if("false".equals(handled))moveTaskToBack(true);});
        }else if(url!=null && url.startsWith(Site.ORIGIN+"/desktop")){
            web.evaluateJavascript("(()=>{if(document.querySelector('.v-dialog.v-overlay--active')){window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return true}const a=document.querySelector('.ebq-back');if(a){a.click();return true}return false})()",
                handled->{if("false".equals(handled))moveTaskToBack(true);});
        }else moveTaskToBack(true);
    }
    @Override public void onDestroy(){
        if(capture!=null) finishCamera(false);
        else if(pending!=null)pending.onReceiveValue(null);
        web.destroy();
        super.onDestroy();
    }
}
