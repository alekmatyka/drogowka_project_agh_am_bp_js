package util;

import DataModel.*;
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
import org.n52.jackson.datatype.jts.JtsModule;

import java.io.File;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

public class StreetModelBuilder {

    StreetModel model = null;
    MathTransform transform = null;

    public StreetModelBuilder() throws FactoryException {

        CoordinateReferenceSystem sourceCRS = CRS.decode("EPSG:4326",true);
        CoordinateReferenceSystem targetCRS = CRS.decode("EPSG:2178",true);
        transform = CRS.findMathTransform(sourceCRS, targetCRS);
    }


    public StreetModel buildFromFile(String path) {
        ObjectMapper objectMapper = new ObjectMapper();
        objectMapper.registerModule(new JtsModule());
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
            //features
            JsonNode features = root.get("features");

            for (JsonNode feature : features) {
                JsonNode properties = feature.get("properties");
                JsonNode geomNode = feature.get("geometry");
                String id = properties.get("@id").textValue();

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
                System.out.println("Nodes in line: "+ transformedLine.getCoordinates().length);
            }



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

        for(int i =0 ; i < nodesList.size(); i++){
            if(i < nodesList.size() - 1 && streetProperties.getWayDirection()!= WayDirection.ONEWAY_BACKWARD){
                //dodaj ulice do przodu
                nodesList.get(i).getOutgoingNodes().add(nodesList.get(i+1));
                //stwórz fragment ulicy (pas w jednym kierunku)
                StreetFragment streetFragment = new StreetFragment(
                        nodesList.get(i),   nodesList.get(i+1), streetProperties);
                //dodaj node przychodzący
                nodesList.get(i+1).addIngoingNode(nodesList.get(i));

                nodesList.get(i).addStreet(streetFragment,nodesList.get(i+1));
                nodesList.get(i+1).addStreet(streetFragment,nodesList.get(i));
            }
            if(i > 0 && streetProperties.getWayDirection()!= WayDirection.ONEWAY_FORWARD){
                //dodaj ulice do tyłu
                nodesList.get(i).getOutgoingNodes().add(nodesList.get(i-1));
                //stwórz fragment ulicy (pas w jednym kierunku)
                StreetFragment streetFragment = new StreetFragment(
                        nodesList.get(i),   nodesList.get(i-1), streetProperties);
                //dodaj node przychodzący
                nodesList.get(i+1).addIngoingNode(nodesList.get(i));

                nodesList.get(i).addStreet(streetFragment,nodesList.get(i-1));
                nodesList.get(i-1).addStreet(streetFragment,nodesList.get(i));
            }
        }

    }
}
