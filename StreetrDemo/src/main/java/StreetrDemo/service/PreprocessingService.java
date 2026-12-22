package StreetrDemo.service;

import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.locationtech.jts.io.ParseException;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import util.PreProcessingStreetModel;
import util.PreprocessingTrafficLight;
import util.StreetModelPreprocessor;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.UUID;

@Service
public class PreprocessingService {

    public UUID preprocessMapData(MultipartFile file) throws IOException, ParseException {
        ObjectMapper mapper = new ObjectMapper();
        UUID fileUUID = UUID.randomUUID();

        Path outputDir = Paths.get("preprocessed");
        try{
            Files.createDirectories(outputDir);
        } catch (IOException e) {
            throw new RuntimeException(e);
        }

        Path outputFile = outputDir.resolve(
                "preprocessed-" + fileUUID + ".json"
        );

        try (
                InputStream input = file.getInputStream();
                JsonParser parser = mapper.getFactory()
                        .createParser(input);
                OutputStream output = Files.newOutputStream(outputFile);
                JsonGenerator generator = mapper.getFactory()
                        .createGenerator(output)
        ){
            generator.useDefaultPrettyPrinter();

            if (parser.nextToken() != JsonToken.START_OBJECT) {
                throw new IOException(
                        "Expected a JSON object at the root"
                );
            }

            generator.writeStartObject();

            generator.writeStringField("uuid",fileUUID.toString());
            //usuń niepotrzebne drogi, zapamiętaj światła i ścieżki, resztę przepisz
            PreProcessingStreetModel streetModel = StreetModelPreprocessor.parseAndFilterMapData(parser,generator,mapper);
            StreetModelPreprocessor.resolveTrafficLightsDirections(streetModel);
            StreetModelPreprocessor.writeTrafficLights(streetModel,generator, mapper);

            generator.writeEndObject();
            return fileUUID;
        } catch (Exception e) {
            Files.deleteIfExists(outputFile);
            throw e;
        }
    }
}
