package com.orbe.stop;

import android.content.ClipData;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Base64;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.UUID;

public final class ResultsProvider extends ContentProvider {
    private static final String AUTHORITY = "com.orbe.stop.results";
    private static final String DATA_PREFIX = "data:image/png;base64,";
    private static final long RETAIN = 24 * 60 * 60 * 1000L;
    private static File directory(Context context) { return new File(context.getCacheDir(), "stop-results"); }

    static void share(Context context, String value) throws IOException {
        if (value == null || value.length() > 2000000 || !value.startsWith(DATA_PREFIX)) {
            throw new IOException("Imagen inválida");
        }
        byte[] image = Base64.decode(value.substring(DATA_PREFIX.length()), Base64.DEFAULT);
        if (image.length < 8 || image[0] != (byte) 137 || image[1] != 'P' || image[2] != 'N' || image[3] != 'G') {
            throw new IOException("Formato inválido");
        }
        File folder = directory(context);
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("No se pudo preparar la imagen");
        File[] old = folder.listFiles();
        if (old != null) {
            for (File file : old) if (System.currentTimeMillis() - file.lastModified() > RETAIN) file.delete();
        }
        String id = UUID.randomUUID().toString() + ".png";
        try (FileOutputStream stream = new FileOutputStream(new File(folder, id))) { stream.write(image); }
        Uri uri = new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath(id).build();
        Intent send = new Intent(Intent.ACTION_SEND).setType("image/png");
        send.putExtra(Intent.EXTRA_STREAM, uri);
        send.setClipData(ClipData.newRawUri("Resultados STOP", uri));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        context.startActivity(Intent.createChooser(send, "Compartir resultados de STOP"));
    }

    private File file(Uri uri) {
        String name = uri.getLastPathSegment();
        if (uri.getPathSegments().size() != 1 || name == null || !name.matches("[a-f0-9-]{36}\\.png")) return null;
        return new File(directory(getContext()), name);
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return "image/png"; }

    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sortOrder) {
        if (projection == null) projection = new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
        MatrixCursor results = new MatrixCursor(projection);
        File file = file(uri);
        if (file != null && file.isFile()) {
            MatrixCursor.RowBuilder row = results.newRow();
            for (String column : projection) row.add(OpenableColumns.SIZE.equals(column) ? file.length()
                : OpenableColumns.DISPLAY_NAME.equals(column) ? "STOP-resultados.png" : null);
        }
        return results;
    }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File file = file(uri);
        if (!"r".equals(mode) || file == null) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
}
