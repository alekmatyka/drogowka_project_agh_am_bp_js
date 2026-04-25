package org.example;

import org.example.DataModel.StreetModel;
import org.example.util.StreetModelBuilder;
import org.geotools.api.referencing.FactoryException;

public class Main {

    static void main() {
        try {
            StreetModelBuilder modelBuilder = new StreetModelBuilder();
            StreetModel model =  modelBuilder.buildFromFile("src/main/resources/nawojki.geojson");
            System.out.println("Final nodes in model: "+ model.getNodeCount());
        } catch (FactoryException e) {
            throw new RuntimeException(e);
        }


    }
}
