package StreetrDemo.presentation;

import StreetrDemo.service.JsonImportService;
import StreetrDemo.service.PreprocessingService;
import StreetrDemo.service.TestJsonExportService;
import StreetrDemo.service.TestSimulationService;
import StreetrDemo.Repo.TrafficLightStateJdbcRepository;
import DataModel.TrafficLightState;
import com.fasterxml.jackson.databind.JsonNode;
import org.locationtech.jts.io.ParseException;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.UUID;

@CrossOrigin(origins = "*")
@RestController
public class ApiController {

    private final JsonImportService jsonImportService;
    private final TestSimulationService testSimulationService;
    private final TestJsonExportService testJsonExportService;
    private final TrafficLightStateJdbcRepository trafficLightStateJdbcRepository;

    private final PreprocessingService preprocessingService;

    public ApiController(JsonImportService jsonImportService, TestSimulationService testSimulationService, TestJsonExportService testJsonExportService, TrafficLightStateJdbcRepository trafficLightStateJdbcRepository, PreprocessingService preprocessingService) {
        this.jsonImportService = jsonImportService;
        this.testSimulationService = testSimulationService;
        this.testJsonExportService = testJsonExportService;
        this.trafficLightStateJdbcRepository = trafficLightStateJdbcRepository;
        this.preprocessingService = preprocessingService;
    }


    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> uploadJson(@RequestParam MultipartFile jsonFile){
        try{
            String jsonContent = new String(jsonFile.getBytes());
            UUID id = jsonImportService.saveGeoJson(jsonContent);

            return ResponseEntity.status(200).body(id);
        } catch (Exception e){
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }

    }


    @PostMapping(value = "/run-preprocessed")
    public ResponseEntity<?> runSimulationFromPreprocessed(
            @RequestParam UUID uuid,
            @RequestParam(defaultValue = "1.0") double spawnRate,
            @RequestParam(defaultValue = "100") int initialVehicles,
            @RequestBody JsonNode options){
        try{
            System.out.println(uuid);
            UUID id = testSimulationService.runSimulationFromIdPreprocessed(uuid,spawnRate,initialVehicles,options);

            return ResponseEntity.status(200).body(id);
        } catch (Exception e){
            e.printStackTrace();
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
    }

    @PostMapping(value = "/run")
    public ResponseEntity<?> runSimulation(
            @RequestParam UUID uuid,
            @RequestParam(defaultValue = "1.0") double spawnRate,
            @RequestParam(defaultValue = "100") int maxVehicles,
            @RequestParam(defaultValue = "false") boolean globalOpt,
            @RequestParam(defaultValue = "100") int sampleSize,
            @RequestParam(defaultValue = "0.3") double relativeStopTime
    ){
        try{
            System.out.println(uuid);
            return ResponseEntity.ok(testSimulationService.runTestSimulationFromId(uuid, spawnRate, maxVehicles, globalOpt, sampleSize, relativeStopTime));
        } catch (Exception e){
            e.printStackTrace();
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }

    }

    @PostMapping(value = "/routes")
    public ResponseEntity<?> sampleRoutes(
            @RequestParam UUID uuid,
            @RequestParam(defaultValue = "1.0") double spawnRate,
            @RequestParam(defaultValue = "0") int at,
            @RequestParam(defaultValue = "1000") int ticks
    ){
        try{
            return ResponseEntity.ok(testSimulationService.sampleRoutesFromId(uuid, spawnRate, at, ticks));
        } catch (Exception e){
            e.printStackTrace();
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
    }

    @GetMapping(value = "/download-model")
    public ResponseEntity<Resource> downloadSimulationModel(@RequestParam UUID uuid){
        try{
            String modelUUID = testJsonExportService.getModelUUIDString(uuid);
            System.out.println(modelUUID);
            Path outputDir = Paths.get("preprocessed");
            Path path = outputDir.resolve("preprocessed-" + modelUUID + ".json");
            if(Files.notExists(path)){
                return ResponseEntity.notFound().build();
            }

            File file = path.toFile();
            Resource resource = new FileSystemResource(file);

            return ResponseEntity.ok()
                    // Tells the browser to treat it as a downloadable file
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\""+"model-" + uuid+".json\"")
                    // Keeps the JSON content type
                    .contentType(MediaType.APPLICATION_JSON)
                    // Optional: Provides progress bars for the client if they know the total size
                    .contentLength(file.length())
                    .body(resource);
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
    }

    @GetMapping(value = "/download-data")
    public ResponseEntity<Resource> downloadSimulationData(@RequestParam UUID uuid){
        try{
            Path outputDir = Paths.get("out");
            Path path = outputDir.resolve("simulation-" + uuid + ".json");
            if(Files.notExists(path)){
                testJsonExportService.exportSimulationData(uuid);
            }
            if(Files.notExists(path)){
                return ResponseEntity.notFound().build();
            }
            File file = path.toFile();
            Resource resource = new FileSystemResource(file);

            return ResponseEntity.ok()
                    // Tells the browser to treat it as a downloadable file
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\""+"simulation-" + uuid+".json\"")
                    // Keeps the JSON content type
                    .contentType(MediaType.APPLICATION_JSON)
                    // Optional: Provides progress bars for the client if they know the total size
                    .contentLength(file.length())
                    .body(resource);



        } catch (Exception e){
            e.printStackTrace();
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }

    }

    @GetMapping(value = "/download")
    public ResponseEntity<Resource> downloadSimulation(@RequestParam UUID uuid){
        try{
            Path outputDir = Paths.get("out");
            Path path = outputDir.resolve("simulation-" + uuid + ".json");
            if(Files.notExists(path)){
                testJsonExportService.exportSimulation(uuid);
            }
            if(Files.notExists(path)){
                return ResponseEntity.notFound().build();
            }
            File file = path.toFile();
            Resource resource = new FileSystemResource(file);

            return ResponseEntity.ok()
                    // Tells the browser to treat it as a downloadable file
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\""+"simulation-" + uuid+".json\"")
                    // Keeps the JSON content type
                    .contentType(MediaType.APPLICATION_JSON)
                    // Optional: Provides progress bars for the client if they know the total size
                    .contentLength(file.length())
                    .body(resource);



        } catch (Exception e){
            e.printStackTrace();
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }

    }

    @GetMapping(value = "/light-states")
    public ResponseEntity<List<TrafficLightState>> lightStates(@RequestParam UUID uuid) {
        try {
            return ResponseEntity.ok(trafficLightStateJdbcRepository.findBySimulationId(uuid));
        } catch (Exception e) {
            e.printStackTrace();
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
    }

    @PostMapping(value = "/preprocessing", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> preprocessModel(@RequestParam MultipartFile file) throws IOException, ParseException {
        try{
            UUID uuid = preprocessingService.preprocessMapData(file);

            Path outputDir = Paths.get("preprocessed");
            Path path = outputDir.resolve("preprocessed-" + uuid + ".json");

            if(Files.notExists(path)){
                return ResponseEntity.notFound().build();
            }
            File outputFile = path.toFile();
            Resource resource = new FileSystemResource(outputFile);

            return ResponseEntity.ok()
                    // Tells the browser to treat it as a downloadable file
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\""+"preprocessed-" + uuid + ".json\"")
                    // Keeps the JSON content type
                    .contentType(MediaType.APPLICATION_JSON)
                    // Optional: Provides progress bars for the client if they know the total size
                    .contentLength(outputFile.length())
                    .body(resource);

        } catch (Exception e){
            e.printStackTrace();
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
    }
}
