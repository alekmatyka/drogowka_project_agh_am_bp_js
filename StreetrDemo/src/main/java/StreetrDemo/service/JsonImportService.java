package StreetrDemo.service;

import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.UUID;

@Service
public class JsonImportService {


    public UUID saveGeoJson(String data){
        UUID id = UUID.randomUUID();

        Path outputDir = Paths.get("geojson");
        try{
            Files.createDirectories(outputDir);
        } catch (IOException e) {
            throw new RuntimeException(e);
        }

        Path file = outputDir.resolve("data-" + id + ".json");
        try{
            Files.writeString(file,data);
            System.out.println(id + " saved succesfully!");
        } catch (IOException e) {
            throw new RuntimeException(e);
        }

        return id;

    }
}
