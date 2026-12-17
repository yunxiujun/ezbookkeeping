package app.ebk.fastentry;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.UUID;

/** Only random, temporary JPEGs issued to the system camera can be opened. */
public final class CaptureProvider extends ContentProvider {
    private static final String AUTHORITY = "app.ebk.fastentry.camera";

    static Uri create(Context context) throws IOException {
        File file = new File(context.getCacheDir(), "capture-" + UUID.randomUUID() + ".jpg");
        if (!file.createNewFile()) throw new IOException("capture unavailable");
        return new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath(file.getName()).build();
    }

    static void clean(Context context) {
        File[] files = context.getCacheDir().listFiles();
        if (files == null) return;
        for (File file : files) {
            if (file.getName().matches("capture-[0-9a-f-]{36}[.]jpg")
                    && file.lastModified() < System.currentTimeMillis() - 86400000L) file.delete();
        }
    }

    static File file(Context context, Uri uri) {
        if (!AUTHORITY.equals(uri.getAuthority()) || uri.getPathSegments().size() != 1
                || !uri.getLastPathSegment().matches("capture-[0-9a-f-]{36}[.]jpg"))
            throw new IllegalArgumentException("invalid capture");
        return new File(context.getCacheDir(), uri.getLastPathSegment());
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { file(getContext(), uri); return "image/jpeg"; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File f = file(getContext(), uri);
        if (!f.isFile()) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.parseMode(mode));
    }
    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
        File f = file(getContext(), uri);
        String[] columns = projection != null ? projection :
                new String[]{ OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
        MatrixCursor cursor = new MatrixCursor(columns, 1);
        MatrixCursor.RowBuilder row = cursor.newRow();
        for (String column : columns) {
            if (OpenableColumns.DISPLAY_NAME.equals(column)) row.add(f.getName());
            else if (OpenableColumns.SIZE.equals(column)) row.add(f.length());
            else row.add(null);
        }
        return cursor;
    }
    @Override public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String s, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues v, String s, String[] args) { throw new UnsupportedOperationException(); }
}
