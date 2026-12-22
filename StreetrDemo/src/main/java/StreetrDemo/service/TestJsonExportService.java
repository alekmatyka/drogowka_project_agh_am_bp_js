package StreetrDemo.service;

import StreetrDemo.Repo.CarPositionJdbcRepository;
import StreetrDemo.Repo.TrafficLightStateJdbcRepository;
import com.fasterxml.jackson.core.JsonFactory;
import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.core.ObjectCodec;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;

import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Array;
import java.time.Instant;
import java.util.UUID;


@Service
public class TestJsonExportService {
    private final CarPositionJdbcRepository repo;
    private final TrafficLightStateJdbcRepository lightRepo;

    public TestJsonExportService(CarPositionJdbcRepository repo, TrafficLightStateJdbcRepository lightRepo) {
        this.repo = repo;
        this.lightRepo = lightRepo;
    }

    private double roundTo7Places(double value) {
        return Math.round(value * 1e7) / 1e7;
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
                    gen.writeNumberField("x", roundTo7Places( rs.getDouble("x")));
                    gen.writeNumberField("y", roundTo7Places( rs.getDouble("y")));
                    gen.writeNumberField("s", roundTo7Places( rs.getDouble("speed")));
                    gen.writeNumberField("l", rs.getDouble("length"));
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

            gen.writeArrayFieldStart("lights_frames");

            final Instant[] currentLightsTime = {null};


            lightRepo.streamSimulation(simulationId, rs -> {
                Instant time = rs.getTimestamp("time").toInstant();
                try {
                    if (!time.equals(currentLightsTime[0])) {
                        if (currentLightsTime[0] != null) {
                            gen.writeEndArray();
                            gen.writeEndObject();
                        }

                        gen.writeStartObject();
                        gen.writeStringField("time", time.toString());
                        gen.writeArrayFieldStart("lights");

                        currentLightsTime[0] = time;
                    }

                    gen.writeStartObject();
                    gen.writeNumberField("x", roundTo7Places( rs.getDouble("x")));
                    gen.writeNumberField("y", roundTo7Places( rs.getDouble("y")));
                    Array greenXArray = rs.getArray("xg");
                    Double[] greenX = (Double[]) greenXArray.getArray();

                    Array greenYArray = rs.getArray("yg");
                    Double[] greenY = (Double[]) greenYArray.getArray();

                    gen.writeArrayFieldStart("green_x");
                    if (greenX != null) {
                        for (Double val : greenX) {
                            if (val != null) {
                                gen.writeNumber(roundTo7Places( val));
                            }
                        }
                    }
                    gen.writeEndArray();

                    gen.writeArrayFieldStart("green_y");
                    if (greenY != null) {
                        for (Double val : greenY) {
                            if (val != null) {
                                gen.writeNumber(roundTo7Places(val));
                            }
                        }
                    }
                    gen.writeEndArray();


                    gen.writeEndObject();
                } catch (IOException e) {
                    e.printStackTrace();
                }

            });

            if (currentLightsTime[0] != null) {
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

    public void exportSimulationData(UUID simulationId) {

        Path outputDir = Paths.get("out");
        try{
            Files.createDirectories(outputDir);
        } catch (IOException e) {
            throw new RuntimeException(e);
        }


        Path file = outputDir.resolve("simulation-" + simulationId + ".json");
        try (OutputStream os = new FileOutputStream(file.toFile())) {

            JsonFactory factory = new JsonFactory();
            JsonGenerator gen = factory.createGenerator(os);

            gen.writeStartObject();
            gen.writeStringField("simulationId", simulationId.toString());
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
                    gen.writeNumberField("x", roundTo7Places( rs.getDouble("x")));
                    gen.writeNumberField("y", roundTo7Places( rs.getDouble("y")));
                    gen.writeNumberField("s", roundTo7Places( rs.getDouble("speed")));
                    gen.writeNumberField("l", rs.getDouble("length"));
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

            gen.writeArrayFieldStart("lights_frames");

            final Instant[] currentLightsTime = {null};


            lightRepo.streamSimulation(simulationId, rs -> {
                Instant time = rs.getTimestamp("time").toInstant();
                try {
                    if (!time.equals(currentLightsTime[0])) {
                        if (currentLightsTime[0] != null) {
                            gen.writeEndArray();
                            gen.writeEndObject();
                        }

                        gen.writeStartObject();
                        gen.writeStringField("time", time.toString());
                        gen.writeArrayFieldStart("lights");

                        currentLightsTime[0] = time;
                    }

                    gen.writeStartObject();
                    gen.writeNumberField("x", roundTo7Places( rs.getDouble("x")));
                    gen.writeNumberField("y", roundTo7Places( rs.getDouble("y")));
                    Array greenXArray = rs.getArray("xg");
                    Double[] greenX = (Double[]) greenXArray.getArray();

                    Array greenYArray = rs.getArray("yg");
                    Double[] greenY = (Double[]) greenYArray.getArray();

                    gen.writeArrayFieldStart("green_x");
                    if (greenX != null) {
                        for (Double val : greenX) {
                            if (val != null) {
                                gen.writeNumber(roundTo7Places( val));
                            }
                        }
                    }
                    gen.writeEndArray();

                    gen.writeArrayFieldStart("green_y");
                    if (greenY != null) {
                        for (Double val : greenY) {
                            if (val != null) {
                                gen.writeNumber(roundTo7Places(val));
                            }
                        }
                    }
                    gen.writeEndArray();


                    gen.writeEndObject();
                } catch (IOException e) {
                    e.printStackTrace();
                }

            });

            if (currentLightsTime[0] != null) {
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

    public String getModelUUIDString(UUID simulationUUID) throws IOException {
        ObjectMapper mapper = new ObjectMapper();

        JsonNode root = mapper.readTree(Path.of("options/options-"+simulationUUID+".json").toFile());
        return root.get("dataUUID").textValue();
    }
}
