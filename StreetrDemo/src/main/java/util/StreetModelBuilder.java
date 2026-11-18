package util;

import DataModel.*;
import DataModel.trafficResolvers.*;
import Events.Event;
import Events.RoadCloseEvent;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.geotools.api.referencing.FactoryException;
import org.geotools.api.referencing.crs.CoordinateReferenceSystem;
import org.geotools.api.referencing.operation.MathTransform;
import org.geotools.api.referencing.operation.TransformException;
import org.geotools.geometry.jts.JTS;
import org.geotools.referencing.CRS;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.LineString;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.io.ParseException;
import org.locationtech.jts.io.geojson.GeoJsonReader;
import org.n52.jackson.datatype.jts.JtsModule;
import org.springframework.boot.jackson.autoconfigure.JacksonProperties;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.*;

public class StreetModelBuilder {

    StreetModel model = null;
    MathTransform transform = null;

    public StreetModelBuilder() throws FactoryException {

        CoordinateReferenceSystem sourceCRS = CRS.decode("EPSG:4326", true);
        CoordinateReferenceSystem targetCRS = CRS.decode("EPSG:2178", true);
        transform = CRS.findMathTransform(sourceCRS, targetCRS);
    }


    public StreetModel buildFromFile(String path) {
        ObjectMapper objectMapper = new ObjectMapper();
        objectMapper.registerModule(new JtsModule());
        Map<String, Point> trafficLightsMap = new HashMap<>();
        model = new StreetModel();

        try {
            //read the file
            InputStream is = getClass()
                    .getClassLoader()
                    .getResourceAsStream(path);

            if (is == null) {
                throw new RuntimeException("File not found in resources: " + path);
            }

            JsonNode root = objectMapper.readTree(is);


            buildFromRoot(root, objectMapper, trafficLightsMap);

        } catch (Exception e) {
            e.printStackTrace();
        }
        return model;
    }

    private void addGeometryToModel(LineString line, StreetProperties streetProperties) {
        //stwórz
        List<JunctionNode> nodesList = new ArrayList<>();
        Coordinate[] coordinates = line.getCoordinates();

        for (Coordinate coordinate : coordinates) {
            JunctionNode node = model.getOrCreateNode(coordinate);
            nodesList.add(node);
        }

        for (int i = 0; i < nodesList.size(); i++) {
            if (i < nodesList.size() - 1 && streetProperties.getWayDirection() != WayDirection.ONEWAY_BACKWARD) {
                //dodaj ulice do przodu
                nodesList.get(i).getOutgoingNodes().add(nodesList.get(i + 1));
                //stwórz fragment ulicy (pas w jednym kierunku)
                StreetFragment streetFragment = new StreetFragment(
                        nodesList.get(i), nodesList.get(i + 1), streetProperties);
                //dodaj node przychodzący
                nodesList.get(i + 1).addIngoingNode(nodesList.get(i));

                nodesList.get(i).addStreet(streetFragment, nodesList.get(i + 1));
                nodesList.get(i + 1).addStreet(streetFragment, nodesList.get(i));
            }
            if (i > 0 && streetProperties.getWayDirection() != WayDirection.ONEWAY_FORWARD) {
                //dodaj ulice do tyłu
                nodesList.get(i).getOutgoingNodes().add(nodesList.get(i - 1));
                //stwórz fragment ulicy (pas w jednym kierunku)
                StreetFragment streetFragment = new StreetFragment(
                        nodesList.get(i), nodesList.get(i - 1), streetProperties);
                //dodaj node przychodzący
                nodesList.get(i - 1).addIngoingNode(nodesList.get(i));

                nodesList.get(i).addStreet(streetFragment, nodesList.get(i - 1));
                nodesList.get(i - 1).addStreet(streetFragment, nodesList.get(i));
            }
        }

    }


    public static boolean validHighwayType(String highwayType) {
        String[] invalidTypes = {"footway", "steps", "path", "cycleway", "pedestrian", "bus_stop"};

        for (String type : invalidTypes) {
            if (highwayType.equals(type)) return false;
        }

        return true;
    }

    private void registerTrafficResolvers(StreetModel streetModel, Map<String, Point> trafficLightsMap) {
        for (JunctionNode node : streetModel.getNodes()) {
            System.out.println("connected street fragments: " + node.getStreetsMap().size());
            if (node.getStreetsMap().size() <= 2) {
                node.setTrafficResolver(new RightHandResolver(node));
                node.setSimplePassThrough(true);
            } else {
                System.out.println("right-hand");
                node.setTrafficResolver(new RightHandResolver(node));
                node.setSimplePassThrough(false);
            }

        }

        for (String streetLightId : trafficLightsMap.keySet()) {
            JunctionNode node = model.getOrCreateNode(trafficLightsMap.get(streetLightId).getCoordinate());
            if (node.getStreetsMap().size() <= 2) {
                node.setTrafficResolver(new SingleDirectionStreetLightResolver(node, 20, 20));
                node.setHasLights(true);
                System.out.println("set " + streetLightId + " as single-direction lights");
            } else {
                node.setTrafficResolver(new MultipleDirectionTrafficResolver(node, 35, 35, 20, 20));
                node.setHasLights(true);
                System.out.println("set " + streetLightId + " as multi-direction lights");
            }
        }

    }

    private void registerTrafficResolvers2(StreetModel streetModel, Map<String, Point> trafficLightsMap) {
        for (JunctionNode node : streetModel.getNodes()) {
            System.out.println("connected street fragments: " + node.getStreetsMap().size());
            if (node.getStreetsMap().size() <= 2) {
                node.setTrafficResolver(new RightHandResolver(node));
                node.setSimplePassThrough(true);
            } else {
                System.out.println("right-hand");
                node.setTrafficResolver(new RightHandResolver(node));
                node.setSimplePassThrough(false);
            }

        }

        for (String streetLightId : trafficLightsMap.keySet()) {
            JunctionNode node = model.getOrCreateNode(trafficLightsMap.get(streetLightId).getCoordinate());
            node.setLightId(streetLightId);
            if (node.getStreetsMap().size() <= 2) {
                node.setTrafficResolver(new DefinedSingleDirectionTrafficResolver(node));
                node.setHasLights(true);
                System.out.println("set " + streetLightId + " as single-direction lights");
            } else {
                node.setTrafficResolver(new DefinedDirectionsTrafficResolver(node));
                node.setHasLights(true);
                System.out.println("set " + streetLightId + " as multi-direction lights");
            }
        }

    }

    public StreetModel buildFromPreprocessedFileWithUUID(UUID uuid, JsonNode options) {
        ObjectMapper objectMapper = new ObjectMapper();
        objectMapper.registerModule(new JtsModule());
        Map<String, Point> trafficLightsMap = new HashMap<>();
        model = new StreetModel();
        Path outputDir = Paths.get("preprocessed");
        Path file = outputDir.resolve("preprocessed-" + uuid + ".json");

        try {
            String data = Files.readString(file);

            JsonNode root = objectMapper.readTree(data);

            buildFromRoot2(root, options, objectMapper, trafficLightsMap);

        } catch (Exception e) {
            e.printStackTrace();
        }
        return model;
    }



    public StreetModel buildFromFileWithUUID(UUID uuid) {
        ObjectMapper objectMapper = new ObjectMapper();
        objectMapper.registerModule(new JtsModule());
        Map<String, Point> trafficLightsMap = new HashMap<>();
        model = new StreetModel();
        Path outputDir = Paths.get("geojson");
        Path file = outputDir.resolve("data-" + uuid + ".json");

        try {
            String data = Files.readString(file);

            JsonNode root = objectMapper.readTree(data);

            buildFromRoot(root,objectMapper, trafficLightsMap);

        } catch (Exception e) {
            e.printStackTrace();
        }
        return model;
    }

    private void buildFromRoot(JsonNode root, ObjectMapper objectMapper, Map<String, Point> trafficLightsMap) throws JsonProcessingException, TransformException {
        JsonNode features = root.get("features");

        Optional<JsonNode> entryNodesOptional = Optional.ofNullable(root.get("entry_nodes"));
        System.out.println(entryNodesOptional);

        Optional<JsonNode> trafficLightOptional = Optional.ofNullable(root.get("traffic_lights"));

        Optional<JsonNode> eventsOptional = Optional.ofNullable(root.get("events"));

        for (JsonNode feature : features) {

            JsonNode properties = feature.get("properties");
            JsonNode geomNode = feature.get("geometry");
            String id = properties.get("@id").textValue();

            String highwayType = properties.get("highway").textValue();
            if (!validHighwayType(highwayType)) continue;

            if (highwayType.equals("traffic_signals")) {
                Point point = (Point) JTS.transform(
                        objectMapper.treeToValue(geomNode, Point.class),
                        this.transform
                );
                trafficLightsMap.put(id, point);

                continue;
            }

            //extract street properties
            StreetProperties streetProperties = new StreetProperties(properties);
            System.out.println(streetProperties);


            //extract street geometry
            //change coordinates so that measured length is in meters
            LineString transformedLine = (LineString)
                    JTS.transform(objectMapper
                                    .treeToValue(geomNode, LineString.class),
                            this.transform);

            addGeometryToModel(transformedLine, streetProperties);

//                System.out.println(properties);
//            System.out.println("Nodes in line: "+ transformedLine.getCoordinates().length);
        }

        for (Point p : trafficLightsMap.values()) {
            if (model.doesNodeExistsAtCoordinate(p.getCoordinate()))
                System.out.println("found corresponding node for traffic light");
            else
                System.out.println("TRAFFIC LIGHT ERROR");
        }

        registerTrafficResolvers2(model, trafficLightsMap);
        if (entryNodesOptional.isPresent()) parseEntryNodesOptions(entryNodesOptional.get(), objectMapper);
        trafficLightOptional.ifPresent(jsonNode -> parseTrafficLightOptions2(jsonNode, objectMapper, trafficLightsMap));
        if (eventsOptional.isPresent()) parseEventsOptions(eventsOptional.get(), objectMapper);
    }
    
    private void buildFromRoot2(JsonNode root, JsonNode options, ObjectMapper objectMapper, Map<String, Point> trafficLightsMap) throws JsonProcessingException, TransformException {
        JsonNode features = root.get("features");

        Optional<JsonNode> entryNodesOptional = Optional.ofNullable(options.get("entry_nodes"));

        Optional<JsonNode> trafficLightOptional = Optional.ofNullable(options.get("traffic_lights"));

        Optional<JsonNode> eventsOptional = Optional.ofNullable(options.get("events"));

        for (JsonNode feature : features) {

            JsonNode properties = feature.get("properties");
            JsonNode geomNode = feature.get("geometry");
            String id = properties.get("@id").textValue();

            String highwayType = properties.get("highway").textValue();
            if (!validHighwayType(highwayType)) continue;

            if (highwayType.equals("traffic_signals")) {
                Point point = (Point) JTS.transform(
                        objectMapper.treeToValue(geomNode, Point.class),
                        this.transform
                );
                trafficLightsMap.put(id, point);

                continue;
            }

            StreetProperties streetProperties = new StreetProperties(properties);
            System.out.println(streetProperties);
            
            LineString transformedLine = (LineString)
                    JTS.transform(objectMapper
                                    .treeToValue(geomNode, LineString.class),
                            this.transform);

            addGeometryToModel(transformedLine, streetProperties);

        }

        for (Point p : trafficLightsMap.values()) {
            if (model.doesNodeExistsAtCoordinate(p.getCoordinate()))
                System.out.println("found corresponding node for traffic light");
            else
                System.out.println("TRAFFIC LIGHT ERROR");
        }

        registerTrafficResolvers2(model, trafficLightsMap);
        if (entryNodesOptional.isPresent()) parseEntryNodesOptions(entryNodesOptional.get(), objectMapper);
        trafficLightOptional.ifPresent(jsonNode -> parseTrafficLightOptions2(jsonNode, objectMapper, trafficLightsMap));
        if (eventsOptional.isPresent()) parseEventsOptions(eventsOptional.get(),objectMapper);
    }

    private void parseTrafficLightOptions2(JsonNode jsonNode, ObjectMapper objectMapper, Map<String, Point> trafficLightsMap) {
        for(JsonNode trafficLightOption: jsonNode){
            String optionType = trafficLightOption.get("type").textValue();
            System.out.println(" traffic Light option type : " + optionType);

            LightsTrafficResolver trafficLight;
            if (!optionType.equals("group")) {
                Optional<JsonNode> nodeIdOpt = Optional.ofNullable(trafficLightOption.get("@id"));
                if (nodeIdOpt.isEmpty()) continue;

                String nodeId = nodeIdOpt.get().textValue();
                if (trafficLightsMap.containsKey(nodeId)) {
                    System.out.println("traffic light node "+ nodeId +" for options found");

                } else {
                    System.out.println("traffic light node for options missing");
                    continue;
                }

                trafficLight = (LightsTrafficResolver) model.getOrCreateNode(
                        trafficLightsMap.get(nodeId).getCoordinate()
                ).getTrafficResolver();
            } else {
                trafficLight = null;
            }

            JsonNode directions = null;
            Optional<JsonNode> phasesOptional = Optional.empty();

            switch (optionType){
                case "single":
                    if (trafficLight.getType() != TrafficResolverType.LIGHTS_SINGLE) {
                        System.out.println("incompatible light type");
                        break;
                    }
                    if (trafficLight.isGroup()) {
                        System.out.println("light already in group");
                        break;
                    }

                    //dodaj kierunki
                    directions = trafficLightOption.get("directions");
                    registerLightDirections(trafficLight,directions);

                    //dodaj fazy
                    phasesOptional =  Optional.ofNullable(trafficLightOption.get("phases"));
                    if(phasesOptional.isPresent()){
                        registerLightPhases(trafficLight,phasesOptional.get(),null);
                    } else {
                        trafficLight.addPhase(new DefinedDirectionPhaseData(
                                List.of(1,2),List.of(),30
                        ));
                        trafficLight.addPhase(new DefinedDirectionPhaseData(
                                List.of(),List.of(),30
                        ));
                    }
                    System.out.println(trafficLight.getPhases().size());
                    break;

                case "multiple":

                    if (trafficLight.getType() != TrafficResolverType.LIGHTS_MULTI_DIRECTION) {
                        System.out.println("incompatible light type");
                        break;
                    }
                    if (trafficLight.isGroup()) {
                        System.out.println("light already in group");
                        break;
                    }

                    directions = trafficLightOption.get("directions");
                    registerLightDirections(trafficLight,directions);
                    phasesOptional =  Optional.ofNullable(trafficLightOption.get("phases"));
                    if(phasesOptional.isPresent()){
                        registerLightPhases(trafficLight,phasesOptional.get(),null);
                    } else {
                        DefinedDirectionsTrafficResolver directedTrafficLight = (DefinedDirectionsTrafficResolver) trafficLight;
                        directedTrafficLight.defaultCycle();
                    }
                    break;
                case "group":
                    JsonNode groupNodesNode = trafficLightOption.get("nodes");
                    if(groupNodesNode == null) break;
                    Map<String, LightsTrafficResolver> groupLights = new HashMap<>();

                    //zbieramy światła do grupy
                    for(JsonNode groupNodeNode: groupNodesNode){
                        String id = groupNodeNode.get("id").textValue();
                        String type = groupNodeNode.get("type").textValue();

                        if (trafficLightsMap.containsKey(id)) {
                            System.out.println("traffic light node for options found");

                        } else {
                            System.out.println("traffic light node for options missing");
                            continue;
                        }
                        LightsTrafficResolver nodeTrafficLight = (LightsTrafficResolver) model.getOrCreateNode(
                                trafficLightsMap.get(id).getCoordinate()
                        ).getTrafficResolver();

                        if (nodeTrafficLight.isGroup()) {
                            System.out.println("light already in group");
                            continue;
                        }

                        //rejestrujemy światła
                        directions = trafficLightOption.get("directions");
                        registerLightDirections(nodeTrafficLight,directions);

                        //jeśli typ się zgadza, dodaj do mapy
                        if(type.equals("single") && nodeTrafficLight.getType()==TrafficResolverType.LIGHTS_SINGLE){
                            nodeTrafficLight.setGroup(true);
                            nodeTrafficLight.clearPhases();
                            groupLights.put(id,nodeTrafficLight);
                        }

                        if(type.equals("multiple") && nodeTrafficLight.getType()==TrafficResolverType.LIGHTS_MULTI_DIRECTION){
                            nodeTrafficLight.setGroup(true);
                            nodeTrafficLight.clearPhases();
                            groupLights.put(id,nodeTrafficLight);
                        }
                    }

                    JsonNode phases = trafficLightOption.get("phases");
                    for(JsonNode phase: phases) {
                        //czas trwana
                        int phaseDuration = phase.get("duration").asInt();
                        //kopia mapy
                        Set<String> idSet = new HashSet<>(groupLights.keySet());
                        JsonNode phaseNodes = phase.get("nodes");

                        for(JsonNode phaseNode: phaseNodes){
                            String id = phaseNode.get("@id").textValue();
                            if(groupLights.containsKey(id)){
                                LightsTrafficResolver nodeTrafficLight = groupLights.get(id);
                                JsonNode ligthPhases = phaseNode.get("phases");
                                registerLightPhases(nodeTrafficLight,ligthPhases,phaseDuration);

                                idSet.remove(id);
                            }
                        }
                    }
                    break;

            }

        }
    }

    public void registerLightPhases(LightsTrafficResolver trafficLight, JsonNode phases, Integer duration){
        System.out.println("registering light phases");
        for(JsonNode phaseNode: phases){
            int phaseDuration = duration != null ? duration : phaseNode.get("duration").intValue();
            JsonNode passNode = phaseNode.get("pass");
            JsonNode toNode = phaseNode.get("to");

            List<Integer> pass = new ArrayList<>();
            List<Integer> to = new ArrayList<>();

            for(JsonNode dir: passNode){
                pass.add(dir.intValue());
            }

            if(toNode != null){
                for(JsonNode dir: toNode){
                    to.add(dir.intValue());
                }
            }

            trafficLight.addPhase(new DefinedDirectionPhaseData(pass,to,phaseDuration));
        }
    }

    public void registerLightDirections(LightsTrafficResolver trafficLight, JsonNode directions){
        GeoJsonReader reader = new GeoJsonReader();
        for(JsonNode dirNode: directions){
            int dirId = dirNode.get("dirId").intValue();
            if(dirId == 0) continue; //TODO: może to zmienić
            try {
                Point point = (Point) JTS.transform(
                        reader.read(dirNode.get("geometry").toString()),
                        this.transform
                );

                JunctionNode node = this.model.getOrCreateNode(point.getCoordinate());
                if(!(trafficLight.getNode().getIngoingNodes().contains(node) || trafficLight.getNode().getOutgoingNodes().contains(node)))
                    throw new RuntimeException("Node isnt connected to TrafficLight node");

                trafficLight.addDirection(dirId,node);

            } catch (TransformException e) {
                throw new RuntimeException(e);
            } catch (ParseException e) {
                throw new RuntimeException(e);
            }
        }
    }


    private void parseEntryNodesOptions(JsonNode options, ObjectMapper objectMapper) throws JsonProcessingException, TransformException {
        for (JsonNode entryNode : options) {
            JsonNode geomNode = entryNode.get("geometry");
            int sourcePriority = entryNode.get("source_priority").asInt(0);
            int destinationPriority = entryNode.get("destination_priority").asInt(0);
            System.out.println("s: " + sourcePriority + " d: " + destinationPriority);
            Point point = (Point) JTS.transform(
                    objectMapper.treeToValue(geomNode, Point.class),
                    this.transform
            );
            System.out.println(point.getCoordinate());
            if (this.model.doesNodeExistsAtCoordinate(point.getCoordinate())) {
                System.out.println("entry node found");
                JunctionNode node = this.model.getOrCreateNode(point.getCoordinate());
                this.model.addCustomEntryNode(
                        new EntryNodeRecord(
                                node, sourcePriority, destinationPriority
                        )
                );
            }


        }


    }

    private void parseEventsOptions(JsonNode options, ObjectMapper objectMapper) throws JsonProcessingException, TransformException {
        for (JsonNode eventNode : options) {
            String eventType = eventNode.get("event_type").textValue();
            int startTime = eventNode.get("start_time").asInt(0);

            Set<JunctionNode> affectedNodes = new HashSet<>();
            System.out.println(eventType + startTime);

            JsonNode affectedNodesList = eventNode.get("nodes");

            if (affectedNodesList != null) {
                for (JsonNode geomNode : affectedNodesList) {
                    Point point = (Point) JTS.transform(
                            objectMapper.treeToValue(geomNode, Point.class),
                            this.transform
                    );
                    System.out.println(point.getCoordinate());
                    if (this.model.doesNodeExistsAtCoordinate(point.getCoordinate())) {
                        System.out.println("entry node found");
                        JunctionNode node = this.model.getOrCreateNode(point.getCoordinate());
                        affectedNodes.add(node);
                    }

                }
            }

            JsonNode affectedWaysList = eventNode.get("ways");
            if (affectedWaysList != null) {
                for (JsonNode geomNode : affectedWaysList) {
                    LineString transformedLine = (LineString)
                            JTS.transform(objectMapper.treeToValue(geomNode, LineString.class),
                                    this.transform);

                    Coordinate[] coordinates = transformedLine.getCoordinates();

                    for (Coordinate coordinate : coordinates) {
                        JunctionNode node = model.getOrCreateNode(coordinate);

                        affectedNodes.add(node);
                    }
                }
            }

            if (eventType.equals("CLOSE")) {
                Event event = new RoadCloseEvent(startTime, affectedNodes.stream().toList());

                model.addEvent(event);
            }
        }
    }


    private void parseTrafficLightOptions(JsonNode options, ObjectMapper objectMapper, Map<String, Point> trafficLightsMap) {
        for (JsonNode trafficLightOption : options) {
            String optionType = trafficLightOption.get("type").textValue();
            System.out.println(" traffic Light option type : " + optionType);
            //sprawdz, czy nie grupa
            LightsTrafficResolver trafficLight;
            if (!optionType.equals("group")) {
                Optional<JsonNode> nodeIdOpt = Optional.ofNullable(trafficLightOption.get("@id"));
                if (nodeIdOpt.isEmpty()) continue;

                String nodeId = nodeIdOpt.get().textValue();
                if (trafficLightsMap.containsKey(nodeId)) {
                    System.out.println("traffic light node for options found");

                } else {
                    System.out.println("traffic light node for options missing");
                    continue;
                }

                trafficLight = (LightsTrafficResolver) model.getOrCreateNode(
                        trafficLightsMap.get(nodeId).getCoordinate()
                ).getTrafficResolver();
            } else {
                trafficLight = null;
            }


            switch (optionType) {
                case "single":
                    if (trafficLight.getType() != TrafficResolverType.LIGHTS_SINGLE) {
                        System.out.println("incompatible light type");
                        break;
                    }
                    if (trafficLight.isGroup()) {
                        System.out.println("light already in group");
                        break;
                    }
                    Optional.ofNullable(trafficLightOption.get("phases")).ifPresent(
                            phases -> {
                                //wyczyść fazy nodea
                                trafficLight.clearPhases();

                                for (JsonNode phase : phases) {
                                    int phaseDuration = phase.get("duration").asInt();
                                    boolean isGreen = phase.get("isGreen").asBoolean();
                                    LightPhase lightPhase = new LightPhase(phaseDuration, isGreen);
                                    //dodaj fazę
                                    System.out.println(phaseDuration + " " + isGreen);
                                    trafficLight.addPhase(lightPhase);
                                    continue;
                                }
                            }
                    );
                    break;

                case "multiple":
                    if (trafficLight.getType() != TrafficResolverType.LIGHTS_MULTI_DIRECTION) {
                        System.out.println("incompatible light type");
                        break;
                    }
                    if (trafficLight.isGroup()) {
                        System.out.println("light already in group");
                        break;
                    }

                    Optional.ofNullable(trafficLightOption.get("phases")).ifPresent(
                            phases -> {
                                //wyczyść fazy nodea
                                trafficLight.clearPhases();

                                for (JsonNode phase : phases) {
                                    int phaseDuration = phase.get("duration").asInt();
                                    int phaseNumber = phase.get("phase").asInt();
                                    LightPhase lightPhase = new LightPhase(phaseDuration, phaseNumber);
                                    //dodaj fazę
                                    System.out.println(phaseDuration + " " + phaseNumber);
                                    trafficLight.addPhase(lightPhase);
                                    continue;
                                }
                            }
                    );
                case "group":
                    JsonNode groupNodesNode = trafficLightOption.get("nodes");
                    if (groupNodesNode == null) break;
                    Map<String, LightsTrafficResolver> groupLights = new HashMap<>();

                    //zbieramy światła do grupy
                    for (JsonNode groupNodeNode : groupNodesNode) {
                        String id = groupNodeNode.get("id").textValue();
                        String type = groupNodeNode.get("type").textValue();

                        if (trafficLightsMap.containsKey(id)) {
                            System.out.println("traffic light node for options found");

                        } else {
                            System.out.println("traffic light node for options missing");
                            continue;
                        }
                        LightsTrafficResolver nodeTrafficLight = (LightsTrafficResolver) model.getOrCreateNode(
                                trafficLightsMap.get(id).getCoordinate()
                        ).getTrafficResolver();

                        if (nodeTrafficLight.isGroup()) {
                            System.out.println("light already in group");
                            continue;
                        }

                        //jeśli typ się zgadza, dodaj do mapy
                        if (type.equals("single") && nodeTrafficLight.getType() == TrafficResolverType.LIGHTS_SINGLE) {
                            nodeTrafficLight.setGroup(true);
                            nodeTrafficLight.clearPhases();
                            groupLights.put(id, nodeTrafficLight);
                        }

                        if (type.equals("multiple") && nodeTrafficLight.getType() == TrafficResolverType.LIGHTS_MULTI_DIRECTION) {
                            nodeTrafficLight.setGroup(true);
                            nodeTrafficLight.clearPhases();
                            groupLights.put(id, nodeTrafficLight);
                        }
                    }

                    //przechodzimy po fazach
                    JsonNode phases = trafficLightOption.get("phases");
                    for (JsonNode phase : phases) {
                        //czas trwana
                        int phaseDuration = phase.get("duration").asInt();
                        //kopia mapy
                        Set<String> idSet = new HashSet<>(groupLights.keySet());
                        JsonNode phaseNodes = phase.get("nodes");
                        for (JsonNode phaseNode : phaseNodes) {
                            String id = phaseNode.get("id").textValue();
                            if (groupLights.containsKey(id)) {
                                LightsTrafficResolver nodeTrafficLight = groupLights.get(id);
                                if (nodeTrafficLight.getType() == TrafficResolverType.LIGHTS_SINGLE) {
                                    nodeTrafficLight.addPhase(
                                            new LightPhase(phaseDuration, true)
                                    );
                                } else if (nodeTrafficLight.getType() == TrafficResolverType.LIGHTS_MULTI_DIRECTION) {
                                    //TODO: błedooporność
                                    int phaseNumber = phaseNode.get("phase").asInt(0);
                                    nodeTrafficLight.addPhase(
                                            new LightPhase(phaseDuration, phaseNumber)
                                    );
                                }

                                idSet.remove(id);
                            }
                        }

                        for (String id : idSet) {
                            LightsTrafficResolver nodeTrafficLight = groupLights.get(id);
                            if (nodeTrafficLight.getType() == TrafficResolverType.LIGHTS_SINGLE) {
                                nodeTrafficLight.addPhase(
                                        new LightPhase(phaseDuration, false)
                                );
                            } else if (nodeTrafficLight.getType() == TrafficResolverType.LIGHTS_MULTI_DIRECTION) {
                                nodeTrafficLight.addPhase(
                                        new LightPhase(phaseDuration, 0)
                                );
                            }
                        }
                    }


                case null, default:
                    break;
            }
        }
    }

}


