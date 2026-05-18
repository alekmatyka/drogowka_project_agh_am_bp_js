package StreetrDemo.service;

import StreetrDemo.Repo.CarPositionJdbcRepository;
import com.fasterxml.jackson.core.JsonFactory;
import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.core.ObjectCodec;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;

import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Instant;
import java.util.UUID;


@Service
public class TestJsonExportService {
    private final CarPositionJdbcRepository repo;

    public TestJsonExportService(CarPositionJdbcRepository repo) {
        this.repo = repo;
    }

    public void exportSimulation(UUID simulationId) {

        Path outputDir = Paths.get("out");
        try{
            Files.createDirectories(outputDir);
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
        Path modelDir = Paths.get("geojson");


        Path file = outputDir.resolve("simulation-" + simulationId + ".json");
        Path modelFile = modelDir.resolve("data-"+simulationId+".json");
        try (OutputStream os = new FileOutputStream(file.toFile())) {

            JsonFactory factory = new JsonFactory();
            JsonGenerator gen = factory.createGenerator(os);




            gen.writeStartObject();
            gen.writeStringField("simulationId", simulationId.toString());
            if(Files.exists(modelFile)){
                String data = Files.readString(modelFile);

                gen.writeRaw(", \"model\": " + data);
            }
            gen.writeArrayFieldStart("frames");

            final Instant[] currentTime = {null};


            repo.streamSimulation(simulationId, rs -> {
                Instant time = rs.getTimestamp("time").toInstant();
                try {
                    if (!time.equals(currentTime[0])) {
                        if (currentTime[0] != null) {
                            gen.writeEndArray();
                            gen.writeEndObject();
                        }

                        gen.writeStartObject();
                        gen.writeStringField("time", time.toString());
                        gen.writeArrayFieldStart("cars");

                        currentTime[0] = time;
                    }

                    gen.writeStartObject();
                    gen.writeNumberField("id", rs.getInt("car_id"));
                    gen.writeNumberField("x", rs.getDouble("x"));
                    gen.writeNumberField("y", rs.getDouble("y"));
                    gen.writeNumberField("s", rs.getDouble("speed"));
                    gen.writeEndObject();
                } catch (IOException e) {
                    e.printStackTrace();
                }

            });

            if (currentTime[0] != null) {
                gen.writeEndArray();
                gen.writeEndObject();
            }

            gen.writeEndArray();
            gen.writeEndObject();
            gen.close();

        } catch (Exception e) {
            throw new RuntimeException(e);
        }finally {
            System.out.println("ended simulation export");
        }
    }
}
