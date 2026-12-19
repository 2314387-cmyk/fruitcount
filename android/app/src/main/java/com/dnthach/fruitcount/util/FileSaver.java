package com.dnthach.fruitcount.util;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** Lưu tệp web tải xuống (báo cáo CSV/HTML, ảnh kết quả, bản sao lưu) vào thư mục Tải xuống/FruitCount. */
public final class FileSaver {
    private FileSaver() {
    }

    /** @return nơi đã lưu (để web báo lại), "share" nếu mở bảng Chia sẻ. */
    public static String save(Context ctx, byte[] data, String name, String mime) throws IOException {
        name = SharedInbox.safeName(name);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver r = ctx.getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/FruitCount");
            Uri uri = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new IOException("Không tạo được tệp trong Tải xuống.");
            try (OutputStream out = r.openOutputStream(uri)) {
                if (out == null) throw new IOException("Không ghi được tệp.");
                out.write(data);
            }
            final String shown = name;
            new Handler(Looper.getMainLooper()).post(() ->
                    Toast.makeText(ctx, "Đã lưu vào Tải xuống/FruitCount: " + shown, Toast.LENGTH_LONG).show());
            return "Tải xuống/FruitCount/" + name;
        }
        // Android 9 trở xuống: lưu vào thư mục của app rồi mở bảng Chia sẻ để người dùng chọn nơi lưu / gửi đi
        File dir = ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) dir = ctx.getCacheDir();
        File file = new File(dir, name);
        try (FileOutputStream fo = new FileOutputStream(file)) {
            fo.write(data);
        }
        share(ctx, file, mime, name);
        return "share";
    }

    /** Mở bảng Chia sẻ của Android cho một tệp của app. */
    public static void share(Context ctx, File file, String mime, String title) {
        Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".files", file);
        Intent send = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent chooser = Intent.createChooser(send, title).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        new Handler(Looper.getMainLooper()).post(() -> ctx.startActivity(chooser));
    }
}
