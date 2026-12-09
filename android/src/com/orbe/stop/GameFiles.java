package com.orbe.stop;

import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

final class GameFiles {
    private final Map<String, byte[]> files = new HashMap<>();

    static GameFiles load(InputStream resource) throws IOException {
        GameFiles payload = new GameFiles();
        try (ZipInputStream zip = new ZipInputStream(resource)) {
            byte[] buffer = new byte[8192];
            for (ZipEntry entry; (entry = zip.getNextEntry()) != null;) {
                if (entry.isDirectory()) continue;
                ByteArrayOutputStream content = new ByteArrayOutputStream();
                for (int count; (count = zip.read(buffer)) != -1;) content.write(buffer, 0, count);
                payload.files.put(entry.getName(), content.toByteArray());
            }
        }
        return payload;
    }

    byte[] get(String name) throws IOException {
        byte[] content = files.get(name);
        if (content == null || content.length == 0) throw new FileNotFoundException(name);
        return content;
    }
}
